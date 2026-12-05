import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession,svgXml} from './model.mjs';

const base={op:'gradient.set',id:'ink',type:'linearGradient',units:'userSpaceOnUse',spread:'reflect',coords:{x1:2,y1:5,x2:40,y2:35},transform:'rotate(5 25 20)',stops:[{id:'low',offset:0,color:'#315b76',opacity:.45},{id:'high',offset:1,color:'#bd744e'}],target:'cloth'};
const linked={op:'gradient.set',id:'shine',type:'radialGradient',href:'#ink',coords:{cx:'50%',cy:'40%',r:'57%',fx:'28%',fy:'31%',fr:'4%'},target:'cloth',paint:'stroke'};
function doc(){const m=blankProject('渐变',110,80);m.source.svg.push(['rect',{id:'cloth',width:'90',height:'60'}]);return documentSession(m);}

test('nonlocal geometry, href inheritance, CSS-aware stop edits, clearing direct axes, stable ID and undo across reopen',()=>{
  const s=doc(),start=svgXml(s.model.source.svg);
  s.dispatch({op:'batch',commands:[{op:'create',tag:'style',id:'css',text:'#low{stop-color:blue!important}'},base,linked]});
  assert.equal(s.index.get('ink')[1].gradientTransform,base.transform);assert.equal(s.index.get('shine')[1].href,'#ink');
  assert.match(s.index.get('low')[1].style,/stop-color:#315b76 !important/);assert.match(s.index.get('cloth')[1].style,/stroke:url\(#shine\)/);
  s.dispatch({op:'gradient-stop',id:'ink',index:1,action:'set',offset:.82,opacity:.67,color:'#c66d51'});
  s.dispatch({op:'gradient.set',id:'shine',type:'radialGradient',coords:{fx:null},spread:'repeat'});
  s.dispatch({op:'gradient.set',id:'shine',type:'radialGradient',spread:null,units:null});
  assert.equal(s.index.get('shine')[1].fx,undefined);assert.equal(s.index.get('shine')[1].spreadMethod,undefined);
  assert.equal(s.index.get('high')[1].offset,'0.82');assert.match(s.index.get('high')[1].style,/0.67/);
  const end=svgXml(s.model.source.svg),copy=documentSession(JSON.parse(JSON.stringify(s.model)));
  for(let i=0;i<4;i++)copy.dispatch({op:'undo'});assert.equal(svgXml(copy.model.source.svg),start);
  for(let i=0;i<4;i++)copy.dispatch({op:'redo'});assert.equal(svgXml(copy.model.source.svg),end);
});
test('reject dangling and cyclic href, negative radius, overwriting existing stops or invalid color; no partial edit',()=>{
  const s=doc();s.dispatch({op:'batch',commands:[base,linked]});const original=svgXml(s.model.source.svg),rev=s.model.revision;
  for(const extra of [{id:'ink',type:'linearGradient',href:'#shine'},{href:'#missing'},{coords:{r:-1}},
      {id:'ink',type:'linearGradient',stops:base.stops},{id:'new',stops:[{offset:.5,color:'not-a-color'}]},
      {href:'remote-file.svg#ink'},{coords:{x1:'48%'}},{paint:'stroke-width',target:'cloth'}]){
    assert.throws(()=>s.dispatch({op:'gradient.set',id:'shine',type:'radialGradient',...extra}));
    assert.equal(svgXml(s.model.source.svg),original);assert.equal(s.model.revision,rev);
  }
  s.dispatch({op:'gradient.set',id:'copy',type:'radialGradient',stops:[{offset:0,color:'white'}]});
  assert.ok(s.index.has('copy-stop-1'));assert.throws(()=>s.dispatch({op:'delete',id:'ink'}),/引用/);
});
