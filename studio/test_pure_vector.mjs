import test from 'node:test';
import assert from 'node:assert/strict';
import {requireVectorArt, vectorArtIssues} from '../svg-live2d/template/vector-art.mjs';

const svg = (...children) => ({svg: ['svg', {}, ...children]});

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
