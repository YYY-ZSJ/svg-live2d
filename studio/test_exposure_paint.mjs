import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {localPaintServer,sourcePaintBox} from './exposure-local-paint.mjs';
import {documentSession} from './model.mjs';

function patterns(attrs,extension={}){
  return new Map([['original',['pattern',{id:'original',...attrs}]],['inherited',['pattern',{id:'inherited','xlink:href':'#original',...extension}]]]);
}
test('resolve local SVG pattern coordinates, tile origin, template viewBox and fractions explicitly',()=>{
  const box=[7,11,80,25],arg=['inherited','fixed',box];
  const tile=localPaintServer(patterns({x:'-25%',y:'.2',width:'25%',height:'.4',viewBox:'0 0 8 4'}),...arg);
  assert.deepEqual(tile,['pattern',{id:'fixed',href:'#inherited',patternUnits:'userSpaceOnUse',x:'-13',y:'16',width:'20',height:'10'}]);
  const content=localPaintServer(patterns({patternUnits:'userSpaceOnUse',patternContentUnits:'objectBoundingBox',width:'16px',height:'5'}),...arg);
  assert.equal(content[1].viewBox,'0 0 0.2 0.2');assert.equal(content[1].preserveAspectRatio,'none');
  assert.equal(content[1].width,undefined);
  assert.throws(()=>localPaintServer(patterns({patternUnits:'userSpaceOnUse',patternContentUnits:'objectBoundingBox',width:'10%',height:5}),...arg),/视口/);
  assert.throws(()=>localPaintServer(patterns({width:2,height:2,href:'#inherited'}),...arg),/循环/);
  assert.throws(()=>localPaintServer(patterns({width:2,height:2,href:'#lost'}),...arg),/本地/);
  assert.throws(()=>localPaintServer(patterns({width:0,height:2}),...arg),/非空/);
  const animated=patterns({width:'.2',height:'.2'});animated.get('original').push(['animate',{attributeName:'width'}]);
  assert.throws(()=>localPaintServer(animated,...arg),/动态材质/);
  assert.throws(()=>sourcePaintBox('M0 0H80V25H0Z',box),/源路径/);
  sourcePaintBox('M7 11h80v25h-80z',box);
});
test('gradient uses the measured local box once and inherits authored color stops',()=>{
  const index=new Map([['radial',['radialGradient',{id:'radial',cx:'30%',cy:'.6',r:'.75',fr:'.12',gradientTransform:'translate(.2 0)'}]]]);
  const [tag,a]=localPaintServer(index,'radial','p',[12,9,30,70]);assert.equal(tag,'radialGradient');
  assert.deepEqual(a,{id:'p',href:'#radial',gradientUnits:'userSpaceOnUse',gradientTransform:'matrix(30 0 0 70 18 9)',cx:'0.3',cy:'0.6',r:'0.75',fx:'0.3',fy:'0.6',fr:'0.12'});
  index.set('linear',['linearGradient',{id:'linear',href:'#radial'}]);index.set('mixed',['radialGradient',{id:'mixed',href:'#linear'}]);
  const mixed=localPaintServer(index,'mixed','p',[12,9,30,70])[1];assert.equal(mixed.cx,'0.3');assert.equal(mixed.gradientTransform,a.gradientTransform);
});
const fixture=new URL('./examples/exposure-evidence/cloth/paint-frames/fixed/box-content.svgrig.json',import.meta.url);
test('reject removal after editing or sharing the derived SVG paint without partially undoing the cloth',()=>{
  const s=documentSession(JSON.parse(readFileSync(fixture,'utf8'))),rec=s.model.exposures[0],fixed=rec.contour.fixedPaint;
  const id=fixed.node[1].id,applied=s.index.get('silk')[1].d;
  s.dispatch({op:'attr',id,name:'viewBox',value:'0 0 .5 .5'});
  assert.throws(()=>s.dispatch({op:'exposure.remove',id:rec.id}),/又被编辑/);assert.equal(s.index.get('silk')[1].d,applied);
  s.dispatch({op:'undo'});s.dispatch({op:'style',id:'flap',name:'fill',value:'url(#'+id+')'});
  assert.throws(()=>s.dispatch({op:'exposure.remove',id:rec.id}),/仍被 SVG 引用/);assert.equal(s.index.get('silk')[1].d,applied);
  s.dispatch({op:'undo'});s.dispatch({op:'style',id:'silk',name:'fill',value:'green'});
  assert.throws(()=>s.dispatch({op:'exposure.remove',id:rec.id}),/又被编辑/);
  s.dispatch({op:'undo'});s.dispatch({op:'exposure.remove',id:rec.id});
  assert.equal(s.index.has(id),false);assert.equal(s.index.get('silk')[1].style,'fill: url(#cloth-paint) !important; stroke: none');
});
