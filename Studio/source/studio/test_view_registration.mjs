import test from 'node:test';
import assert from 'node:assert/strict';
import {registerView} from './view-registration.mjs';
import {viewDigest} from './view-source.mjs';
import {at} from './geometry.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';

const points=[[10,10],[21,-3],[-4,18],[40,29],[12,8]];
function correspond(matrix,source=points){return source.map(from=>({from,to:at(matrix,from)}));}
test('independent similarity and shear landmarks at translated origins, noncollinear evidence and collapsed solutions',()=>{
  for(const [mode,m] of [['similarity',[.8,.6,-.6,.8,120,-75]],['affine',[-1.2,.3,.6,.81,500,12]]]){
    const p=correspond(m,points.map(([x,y])=>[x+12000,y-8000])),r=registerView(p,mode);
    assert.ok(r.max<1e-10);m.forEach((v,i)=>assert.ok(Math.abs(r.matrix[i]-v)<1e-8));
    p[0].to[0]+=4;const noisy=registerView(p,mode);
    assert.ok(noisy.max>1&&noisy.rms>0&&noisy.max<=4);
  }
  for(const p of [correspond([1,0,0,1,0,0],[[1,1],[2,2],[3,3]]),points.map(from=>({from,to:[0,0]}))])assert.throws(()=>registerView(p,'affine'));
});
test('donor paths, cross-document IDs, multiple angle ranges, rollback, independent edits and reopen verification',()=>{
  const s=documentSession(blankProject('双色耳夹',140,110)),send=c=>s.dispatch(c),range=()=>[s.model.rig.parameters.yaw.min,s.model.rig.parameters.yaw.max];
  send({op:'param.set',id:'yaw',value:{min:-20,max:20}});send({op:'create',id:'ink',tag:'g'});
  const reference={name:'ear.svg',sha256:'c'.repeat(64),view:[0,0,40,25],svg:['svg',{id:'side'},['defs',{},['linearGradient',{id:'ink'},['stop',{offset:'0','stop-color':'#b22'}]]],
    ['path',{id:'tip',d:'M2 4 Q18 2 23 8L14 18Z',fill:'url(#ink)'}]]};
  const base={op:'view.apply',id:'ear-patch',parent:'drawing',parameter:'yaw',limit:35,pairs:correspond([1,0,0,1,12,15]),maxError:.001,reference,note:'作者提供的侧面耳夹'};
  const rest=structuredClone(s.model),bad=structuredClone(reference);bad.svg[3][1].fill='url(#missing)';
  for(const change of [{pairs:[]},{maxError:-1},{expectReferenceFingerprint:'bad'},{limit:18},{reference:bad},{before:'absent'},{pairs:correspond([0,0,0,0,0,0])}]){
    assert.throws(()=>send({...base,...change}));assert.deepEqual(rest,s.model);
  }
  send({...base,expectReferenceFingerprint:viewDigest(reference)});const right=s.model.viewCorrections[0];
  assert.equal(s.index.get(right.objects.tip)[1].fill,'url(#'+right.objects.ink+')');assert.deepEqual(range(),[-20,35]);
  send({op:'point',id:right.objects.tip,index:0,x:3,y:8});assert.equal(s.index.get(right.objects.tip)[1].d.startsWith('M3 8'),true);
  assert.equal(right.reference.svg[3][1].d,reference.svg[3][1].d);
  send({op:'undo'});send({op:'undo'});assert.deepEqual(s.model.source,rest.source);assert.deepEqual(range(),[-20,20]);send({op:'redo'});
  send({...base,id:'other',limit:-40});send({...base,id:'further',limit:50});send({...base,id:'ear-detail',limit:35});
  send({op:'view.remove',id:'ear-detail'});assert.throws(()=>send({op:'view.remove',id:'ear-patch'}),/外侧/);
  send({op:'view.remove',id:'further'});assert.deepEqual(range(),[-40,35]);
  send({op:'view.remove',id:'other'});assert.deepEqual(range(),[-20,35]);
  send({op:'pose',values:{yaw:29}});assert.throws(()=>send({op:'view.remove',id:'ear-patch'}),/姿态/);
  send({op:'pose',values:{yaw:0}});send({op:'view.remove',id:'ear-patch'});assert.deepEqual(range(),[-20,20]);
  const opened=documentSession(structuredClone(s.model));opened.dispatch({op:'undo'});
  const corrupt=structuredClone(opened.model);corrupt.viewCorrections[0].reference.svg[3][1].d='M0 0Z';
  assert.throws(()=>documentSession(corrupt),/指纹/);
});
