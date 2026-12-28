import assert from 'node:assert/strict';
import {at} from './geometry.mjs';
import {makeSkeleton} from './skeleton.mjs';

const bone=(id,x,y,length,parent=null)=>({id,x,y,length,parent,angle:0});
const ik={id:'reach',type:'ik',bones:['arm'],targetBone:'target'};
const move={id:'move-target',type:'copy',bone:'target',from:'other',channels:['x','y']};
const turn=(id,bone,min)=>({id,type:'limit',bone,min,max:min});
const bones=[bone('common',0,0,3),bone('arm-parent',0,0,3,'common'),bone('arm',0,0,10,'arm-parent'),
  bone('control',0,0,3,'common'),bone('target',10,0,1,'control'),bone('other',0,10,1),bone('back',10,0,1)];
const cases={
  'target-after':[ik,move], 'parent-after':[ik,turn('turn-control','control',90)], 'tip-parent-after':[ik,turn('turn-arm','arm-parent',90)],
  'move-both':[ik,turn('turn-both','common',90)], 'move-before':[move,ik],
  'return':[ik,move,{...move,id:'return',from:'back'}], 'unrelated':[ik,turn('unrelated','other',43)]};
const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
function observe(constraints,pose={},parameters={}){
  const r=makeSkeleton({bones,parameters,constraints})(pose),goal=constraints.find(c=>c.type==='ik');
  const tip=at(r.world.get(goal.bones.at(-1)),[10,0]);
  const target=goal.targetBone?at(r.world.get(goal.targetBone),goal.target??[0,0]):[...goal.target];
  for(const [i,key] of ['x','y'].entries())for(const d of goal.drivers?.[key]??[])target[i]+=((pose[d.parameter]??0)-(d.rest??0))*d.gain;
  return {tip,target,actual:distance(tip,target),reported:r.errors[goal.id],diagnostic:r.ik?.[goal.id]};
}
const observations=Object.fromEntries(Object.entries(cases).map(([k,v])=>[k,observe(v)]));
if(!process.argv.includes('--baseline')){
  for(const [id,v] of Object.entries(observations)){
    assert.ok(Math.abs(v.actual-v.reported)<1e-9,id);assert.deepEqual(v.diagnostic.final.tip,v.tip);assert.deepEqual(v.diagnostic.final.target,v.target);
  }
  const changed=id=>observations[id].diagnostic.changedBy.map(c=>c.id);
  assert.deepEqual(changed('target-after'),['move-target']);assert.equal(observations['target-after'].diagnostic.atSolve.error,0);
  assert.deepEqual(changed('parent-after'),['turn-control']);assert.deepEqual(changed('tip-parent-after'),['turn-arm']);
  assert.deepEqual(changed('move-both'),['turn-both']);assert.equal(observations['move-both'].reported,0);
  assert.deepEqual(changed('move-before'),[]);assert.deepEqual(changed('return'),['move-target','return']);assert.deepEqual(changed('unrelated'),[]);
  const offset=observe([{...ik,target:[1,2],mix:.5,drivers:{x:[{parameter:'sway',gain:2}]}},move],{sway:.75},{sway:{min:-1,max:1}});
  assert.ok(Math.abs(offset.reported-offset.actual)<1e-9);assert.deepEqual(offset.diagnostic.final.target,[2.5,12]);
}
console.log(JSON.stringify(Object.fromEntries(Object.entries(observations).map(([id,v])=>[id,
  {tip:v.tip,target:v.target,actual:v.actual,reported:v.reported,...(v.diagnostic?{atSolve:v.diagnostic.atSolve,changedBy:v.diagnostic.changedBy}:{})}])),null,2));
