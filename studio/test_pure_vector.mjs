import test from 'node:test';
import assert from 'node:assert/strict';
import {requireVectorArt, vectorArtIssues} from '../svg-live2d/template/vector-art.mjs';

const svg = (...children) => ({svg: ['svg', {}, ...children]});

test('pixel-cell drafts remain identifiable in existing projects and new standalone SVG files', () => {
  const source = svg(['path', {id:'shade',d:'M0 0H1V1H0Z'}]);
  const old = {reconstruction:{method:'visible pixel-cell boundary contours'}};
  assert.match(vectorArtIssues(source,old)[0].reason,/分析草稿/);
  assert.deepEqual(vectorArtIssues(source,{inputType:'raster'}),[]);
  source.svg[1]['data-svg-live2d-draft']='pixel-cell';
  assert.throws(()=>requireVectorArt(source),/分析草稿/);
  assert.doesNotThrow(()=>requireVectorArt(source,{allowDraft:true}));
  source.svg.push(['image',{id:'raster',href:'photo.png'}]);
  assert.throws(()=>requireVectorArt(source,{allowDraft:true}),/#raster/);
});

test('independent vector paint, internal references and style literals pass', () => {
  const source = svg(['defs', {}, ['linearGradient', {id:'shade'}], ['path', {id:'lock',d:'M1 1Q4 2 7 5Z'}]],
    ['style', {}, '.hair{fill:url( "#shade" )} /* url(sample.png) */ .literal{--tip:"url(note.png)"}'],
    ['use', {'xlink:href':'#lock'}], ['feImage', {href:'#lock'}]);
  assert.deepEqual(vectorArtIssues(source), []);
});

test('fitted SVG paint works as a standalone fragment and inside its owning group', () => {
  const owner = {'data-paint-owner':'body'};
  const defs = ['defs', {},
    ['linearGradient', {id:'shade', ...owner}, ['stop', {'stop-color':'#321'}]],
    ['mask', {id:'fade', ...owner}, ['rect', {fill:'url(#shade)'}]],
    ['pattern', {id:'wash', ...owner}, ['rect', {fill:'url(#shade)',mask:'url(#fade)'}]]];
  const paint = ['g', {id:'fit_body', ...owner},
    ['path', {'data-paint-stage':'wash', fill:'url(#wash)', d:'M0 0H4V4Z'}],
    ['path', {'data-paint-stage':'detail', fill:'#000', d:'M0 0Q2 3 4 0Z'}],
    ['path', {'data-paint-stage':'detail', fill:'#fff', d:'M1 1Q2 2 3 1Z'}]];
  assert.doesNotThrow(() => requireVectorArt(svg(defs, paint)));
  assert.doesNotThrow(() => requireVectorArt(svg(defs, ['g', {id:'body'}, paint])));
  assert.throws(() => requireVectorArt(svg(defs, ['g', {id:'body'}], paint)), /#fit_body/);
  assert.throws(() => requireVectorArt(svg(['g', {id:'hand'}, paint])), /#fit_body/);
  assert.throws(() => requireVectorArt(svg(defs)), /#shade/);
});

test('paint ownership never exempts the drawing or its definitions from resource checks', () => {
  const owner = {'data-paint-owner':'body'};
  const source = svg(['defs', {}, ['pattern', {id:'wash', ...owner}, ['image', {id:'photo',href:'data:image/png;base64,ABC'}]]],
    ['g', {id:'body'}, ['g', {id:'fit_body', ...owner,style:'fill:url(file.svg#paint)'},
      ['use', {id:'outside',href:'file.svg#ink'}]]]);
  assert.deepEqual(vectorArtIssues(source).map(issue => issue.at), ['#photo','#fit_body','#outside']);
});

test('raster, hidden pattern content, external drawings and orphaned paint report their owners', () => {
  const source = svg(['defs', {}, ['pattern', {}, ['image', {id:'hair', href:'data:image/png;base64,ABC'}]]],
    ['image',{id:'coat','xlink:href':'coat.jpg'}], ['feImage',{id:'map',href:'displace.png'}],
    ['use',{id:'clip',href:'elsewhere.svg#clip'}], ['g',{id:'rows','data-paint-owner':'body'}],
    ['style',{id:'style'},'.neck{fill:url("shade.png")}'], ['style',{id:'sheet'},'@import "face.css"'],
    ['foreignObject',{id:'html'}], ['set', {id:'swap',attributeName:'href',to:'face.png'}]);
  assert.deepEqual(vectorArtIssues(source).map(issue => issue.at),
    ['#hair','#coat','#map','#clip','#rows','#style','#sheet','#html','#swap']);
  assert.throws(() => requireVectorArt(source), /#hair/);
  assert.throws(() => requireVectorArt({...svg(), processingInstructions:[{target:'xml-stylesheet'}]}), /xml-stylesheet/);
});
