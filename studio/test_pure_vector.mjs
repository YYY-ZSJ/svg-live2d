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

test('raster, hidden pattern content, external drawings and fitted paint report their owners', () => {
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
