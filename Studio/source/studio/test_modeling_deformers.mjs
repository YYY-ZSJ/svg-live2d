import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {indexTree} from './model.mjs';
import {applyDataChange} from './change-data.mjs';
import {planModeling} from './modeling-commands.mjs';
import {makeDeformers} from './modeling-deformers.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

const m=modelingFixture(),index=indexTree(m.source.svg),apply=c=>{
  const ds=planModeling(m,index,c);ds.forEach(d=>applyDataChange(m,d,'after'));return ds;
};
const axes=[{parameter:'turn',keys:[-60,0,60]}],angles=[{at:[-60],value:{angle:-30}},{at:[60],value:{angle:30}}];
apply({op:'deformer.set',value:{id:'rotate',kind:'rotation',axes,keys:angles,frame:[1,0,0,1,10,20],targets:[]}});
const offsets=[[0,0],[0,0],[0,0],[0,0],[12,-9],[0,0],[0,0],[0,0],[0,0]];
apply({op:'deformer.set',value:{id:'warp',kind:'warp',axes,keys:[{at:[60],value:{offsets}}],frame:[2,0,0,.5,5,-5],
  grid:{bounds:[0,0,100,30],cols:2,rows:2},parent:'rotate',targets:['sleeve']}});
const count=12*14*6;let peak=0;
for(const t of [-60,-13,0,.1,17,60]){
  const map=makeDeformers(m.rig).solve({turn:t}).get('warp');
  for(let i=0;i<12;i++)for(let j=0;j<14;j++){
    const x=-10+10*i,y=-3+3*j,root=[15+2*x,15+.5*y];
    const ux=Math.max(0,Math.min(100,x)),uy=Math.max(0,Math.min(30,y));
    const w=Math.max(0,t/60)*(1-Math.abs(ux-50)/50)*(1-Math.abs(uy-15)/15);
    const a=(t/2)*Math.PI/180,X=root[0]+24*w-10,Y=root[1]-4.5*w-20;
    const expected=[10+X*Math.cos(a)-Y*Math.sin(a),20+X*Math.sin(a)+Y*Math.cos(a)],actual=map.project(root);
    peak=Math.max(peak,Math.hypot(actual[0]-expected[0],actual[1]-expected[1]));
  }
}
assert.ok(peak<1e-10,peak);
assert.throws(()=>apply({op:'deformer.reparent',id:'rotate',parent:'warp'}),/循环/);
const original=structuredClone(m.rig.deformers[1]),changes=apply({op:'deformer.reparent',id:'warp',parent:null});
assert.deepEqual(m.rig.deformers[1].frame,[2,0,0,.5,15,15]);changes.toReversed().forEach(d=>applyDataChange(m,d,'before'));
assert.deepEqual(m.rig.deformers[1],original);
assert.throws(()=>apply({op:'deformer.bind',id:'warp',target:'torso'}),/材料网格/);
const old=structuredClone(m.rig.skins);
for(const bounds of [[0,0,0,5],[0,0,5,-1],[NaN,0,5,5],[0,5,5]]){
  assert.throws(()=>apply({op:'deformer.bind',id:'warp',target:'torso',bounds}),/源局部边界/);
  assert.deepEqual(m.rig.skins,old);
  assert.deepEqual(m.rig.deformers[1],original);
}
const attached=apply({op:'deformer.bind',id:'warp',target:'torso',bounds:[-20,-35,40,80],cols:2,rows:3});
assert.equal(m.rig.skins.at(-1).mesh.triangles.length,12);
attached.toReversed().forEach(d=>applyDataChange(m,d,'before'));assert.deepEqual(m.rig.skins,old);
assert.throws(()=>apply({op:'deformer.set',value:{...original,targets:['character']}}),/材料网格/);
assert.throws(()=>apply({op:'deformer.set',value:{...original,keys:[{at:[60],value:{offsets:[[1,0]]}}]}}),/网格顶点/);
const result={points:count,largestAnalyticError:peak,localReparentUndo:true,atomicMeshBindingUndo:true};
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');console.log(result);
