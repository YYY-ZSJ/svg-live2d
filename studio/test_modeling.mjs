import assert from 'node:assert/strict';
import {indexTree} from './model.mjs';
import {applyDataChange} from './change-data.mjs';
import {buildKeyform} from './keyforms.mjs';
import {automaticWeights,makeSkeleton} from './skeleton.mjs';
import {at,unit} from './geometry.mjs';
import {validateModeling} from './modeling-check.mjs';
import {planModeling} from './modeling-commands.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {cageMotion} from './skin-surface.mjs';

const m=modelingFixture(),index=indexTree(m.source.svg),apply=cmd=>{
  const ds=planModeling(m,index,cmd);ds.forEach(d=>applyDataChange(m,d,'after'));return ds;
};
const equal=(a,b)=>assert.ok(a.length===b.length&&a.every((n,i)=>Math.abs(n-b[i])<1e-7),JSON.stringify([a,b]));
validateModeling(m.rig,index);
const pure=makeSkeleton(m.rig);
equal(pure(m.pose).delta.get('lower'),unit);
equal(at(pure({...m.pose,turn:30,bend:40}).world.get('lower'),[49,0]),
  [25+49*Math.cos(Math.PI/6)+49*Math.cos(70*Math.PI/180),50+49*Math.sin(Math.PI/6)+49*Math.sin(70*Math.PI/180)]);
const f=buildKeyform(m.rig.forms[0]),hi=f({smile:1,bend:35}).offsets;
assert.ok(hi.some(p=>Math.abs(p[1])>1));
f({smile:.5,bend:17.5}).offsets.forEach((p,i)=>equal(p,hi[i].map(x=>x*.25)));
const cage=m.rig.skins[0].mesh;
equal(cageMotion(cage,cage.vertices).affine,unit);
assert.ok(cageMotion(cage,cage.vertices.map(([x,y])=>[-x,y])).folds.length===cage.triangles.length);

assert.throws(()=>apply({op:'skeleton.remove',id:'upper'}),/父骨|权重/);
assert.throws(()=>apply({op:'skeleton.set',id:'upper',value:{...m.rig.bones[0],parent:'lower'}}),/循环/);
assert.throws(()=>apply({op:'order.set',value:{...m.rig.orders[0],targets:['torso','red']}}),/直接子对象/);
assert.throws(()=>apply({op:'form.key',id:'bulge',at:[1,35],value:{offsets:[[1,2]]}}),/网格/);
assert.throws(()=>apply({op:'constraint.set',value:{id:'loop',type:'ik',targetBone:'lower',bones:['upper']}}),/被控骨链/);
assert.equal(planModeling(m,index,{op:'pose'}),null);
const changes=apply({op:'skin.auto',value:{id:'woven',target:'sleeve'},bounds:[-3,-20,107,40],localToRoot:[1,0,0,1,25,50],cols:4,rows:2});
assert.ok(m.rig.skins[0].vertexWeights.every(w=>Math.abs(Object.values(w).reduce((a,b)=>a+b)-1)<1e-9));
assert.deepEqual(automaticWeights(m.rig.bones,[[74,50]])[0],{lower:.5,upper:.5});
changes.forEach(d=>applyDataChange(m,d,'before'));assert.deepEqual(m.rig.skins[0],modelingFixture().rig.skins[0]);
apply({op:'constraint.set',value:{id:'reach',type:'ik',bones:['upper','lower'],target:[90,85],bend:-1}});
assert.ok(makeSkeleton(m.rig)(m.pose).errors.reach<1e-8);
apply({op:'constraint.set',value:{id:'reach',type:'ik',bones:['upper','lower'],target:[300,50]}});
assert.ok(Math.abs(makeSkeleton(m.rig)(m.pose).errors.reach-177)<1e-8);
apply({op:'constraint.remove',id:'reach'});
apply({op:'constraint.set',value:{id:'mirror',type:'copy',bone:'lower',from:'upper',channels:['angle'],offset:{angle:5}}});
equal(at(makeSkeleton(m.rig)({...m.pose,turn:10}).world.get('lower'),[0,0]),[25+49*Math.cos(Math.PI/18),50+49*Math.sin(Math.PI/18)]);
apply({op:'slot.select',id:'wardrobe',choice:'ochre'});assert.equal(m.rig.slots[0].active,'ochre');
console.log('已通过骨骼、双骨 IK、局部约束、权重、二参数修正、折叠诊断和建模命令回归');
