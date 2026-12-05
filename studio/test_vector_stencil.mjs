import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession,svgXml} from './model.mjs';

function doc(){
  const m=blankProject('裁剪',160,100);m.source.svg.push(['g',{id:'body',transform:'rotate(8 50 40)'},['rect',{id:'coat',width:'95',height:'50'}]]);
  return documentSession(m);
}
const cut={op:'stencil.set',kind:'clipPath',id:'rim',units:'objectBoundingBox',shape:{id:'window',tag:'rect',attrs:{x:.1,y:.2,width:.7,height:.65}}};
const inner={op:'stencil.set',kind:'clipPath',id:'face',units:'userSpaceOnUse',clip:'rim',shape:{id:'iris',tag:'ellipse',attrs:{cx:48,cy:39,rx:45,ry:26}},target:'body'};
const veil={op:'stencil.set',kind:'mask',id:'veil',maskType:'alpha',units:'objectBoundingBox',
  region:{units:'objectBoundingBox',x:'-10%',y:'-10%',width:'120%',height:'120%'},
  shape:{id:'wash',tag:'path',attrs:{d:'M0 0 H1 V1 H0 Z M.3 .3 H.7 V.7 H.3 Z'},rule:'evenodd',opacity:.45,fill:'#000'},target:'body'};

test('multiple shapes, nested clipping, luminance and alpha, source identity, undo and save/reopen',()=>{
  const s=doc(),before=svgXml(s.model.source.svg);s.dispatch({op:'batch',commands:[cut,inner,veil]});
  const initial=svgXml(s.model.source.svg),body=s.index.get('body')[1];
  assert.equal(body.mask,'url(#veil)');assert.equal(body['clip-path'],'url(#face)');
  assert.equal(s.index.get('face')[1]['clip-path'],'url(#rim)');
  assert.equal(s.index.get('wash')[1]['fill-rule'],'evenodd');assert.equal(s.index.get('wash')[1].opacity,'0.45');
  s.dispatch({op:'stencil.set',kind:'mask',id:'veil',maskType:'luminance',shape:{id:'highlight',tag:'circle',attrs:{cx:.3,cy:.35,r:.14},fill:'white'}});
  s.dispatch({op:'stencil.set',kind:'mask',id:'veil',shape:{id:'wash',tag:'path',opacity:.6}});
  assert.equal(s.index.get('wash')[1].d,veil.shape.attrs.d);assert.equal(s.index.get('veil')[1]['mask-type'],'luminance');
  s.dispatch({op:'stencil.apply',id:'veil',target:'coat'});const complete=svgXml(s.model.source.svg);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
  for(let i=0;i<3;i++)reopened.dispatch({op:'undo'});assert.equal(svgXml(reopened.model.source.svg),initial);
  reopened.dispatch({op:'undo'});assert.equal(svgXml(reopened.model.source.svg),before);
  for(let i=0;i<4;i++)reopened.dispatch({op:'redo'});assert.equal(svgXml(reopened.model.source.svg),complete);
});
test('invalid coordinates, type, shape ownership, missing references and cyclic resources roll back whole transaction',()=>{
  const s=doc();s.dispatch({op:'batch',commands:[cut,inner,veil]});
  const source=svgXml(s.model.source.svg),rev=s.model.revision;
  const failures=[
    {...cut,clip:'face'}, {...cut,clip:'veil'}, {...cut,shape:{...cut.shape,attrs:{width:-1}}},
    {...cut,shape:{...cut.shape,opacity:.6}}, {...cut,shape:{...cut.shape,id:'wash'}},
    {...veil,maskType:'screen'}, {...veil,region:{width:'bad'}}, {...veil,units:'cm'},
    {op:'stencil.apply',id:'veil',target:'wash'}, {op:'stencil.apply',id:'coat',target:'body'}
  ];
  for(const cmd of failures){assert.throws(()=>s.dispatch(cmd));assert.equal(s.model.revision,rev);assert.equal(svgXml(s.model.source.svg),source);}
  assert.throws(()=>s.dispatch({op:'batch',commands:[{...cut,id:'new',shape:{...cut.shape,id:'newShape'}},failures[0]]}));
  assert.ok(!s.index.has('new'));assert.equal(svgXml(s.model.source.svg),source);
});
