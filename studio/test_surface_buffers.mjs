import test from 'node:test';
import assert from 'node:assert/strict';
import {unit} from './geometry.mjs';
import {cageBasis,cageMotion} from './skin-surface.mjs';
import {linkedSurface,meshLinkFrame} from './modeling-mesh-links.mjs';
import {buildKeyform,regularCage} from './keyforms.mjs';
import {sampleSurface} from './surface-plan.mjs';

test('R05 · 网格顶点复用保持稀疏修形、混合可见性、翻折和两个角色相互独立',()=>{
  const mesh=regularCage(-80,-75,160,150,9,6);
  const axes=[{parameter:'x',keys:[-1,0,1]},{parameter:'y',keys:[-1,1]}];
  const keys=[[-1,-1],[-1,1],[0,1],[1,-1],[1,1]].map(([x,y])=>({
    at:[x,y],value:{offsets:mesh.vertices.map(([u,v],i)=>[u*x*y*1.2+i*.01,v*y*.2])}
  }));
  const cache=new Map(),forms=[buildKeyform({axes,keys},cache),buildKeyform({axes,keys:[
    {at:[-1,-1],value:{visible:false,opacity:.45}},{at:[1,1],value:{angle:21,scale:[1.3,.7],move:[4,8]}}
  ]},cache)];
  const r={rest:mesh.vertices,skin:{mesh},basis:cageBasis(mesh),forms};
  const buffers=[structuredClone(r.rest),structuredClone(r.rest)],controls=new Map();
  const original=structuredClone(r.rest),visible=new Set();let folds=0;
  for(let i=0;i<=180;i++){
    const actor=i%2,other=structuredClone(buffers[1-actor]);
    const pose={x:Math.cos(i*Math.PI/90),y:-Math.cos(i*Math.PI/45)};
    const offsets=i%3?undefined:r.rest.map((_,j)=>[j%7,j%2]);
    const reference=sampleSurface(r,pose,{},unit,{controls,offsets});
    const batched=sampleSurface({...r,flat:true},pose,{},unit,{controls,offsets,buffer:buffers[actor]});
    assert.equal(batched.posedVertices,buffers[actor]);
    assert.deepEqual(buffers[1-actor],other);
    assert.deepEqual(batched.motion.folds,reference.motion.folds);
    assert.equal(batched.visible,reference.visible);
    assert.equal(batched.opacity,reference.opacity);
    visible.add(batched.visible);folds+=batched.motion.folds.length;
    for(const [j,p] of reference.posedVertices.entries())
      assert.ok(p.every((v,k)=>Math.abs(v-batched.posedVertices[j][k])<1e-10));
  }
  assert.deepEqual(r.rest,original);assert.equal(visible.size,2);assert.ok(folds>0);
});

test('R05 · 同位网格可读同一角色本帧母件，独立变形、不同配准与镜像仍各算折面',()=>{
  const mesh=regularCage(-8,-6,16,12,7,5);
  const mother={skin:{mesh},rootInverse:unit};
  const shifted=[1,0,0,1,.7,1],flip=[-1,0,.2,2,1,-2];
  const sources=[0,1].map(actor=>{
    const points=mesh.vertices.map(([x,y],i)=>[x+(i%4===actor?6:0),y+actor]);
    const motion=cageMotion(mesh,points,cageBasis(mesh),false);
    assert.ok(motion.folds.length);
    return {points,motion};
  });
  for(const materialToSource of [unit,shifted,flip]){
    const link=meshLinkFrame({materialToSource,pinToSource:true},{root:unit},mother);
    const record={skin:{mesh:link.mesh},link,basis:cageBasis(link.mesh)};
    for(const source of [...sources,{points:sources[1].points}])for(const base of [unit,shifted,flip]){
      const expected=linkedSurface(record,source,base,unit);
      const actual=linkedSurface({...record,flat:true},source,base,unit);
      assert.deepEqual(actual.posedVertices,expected.posedVertices);
      assert.deepEqual(actual.motion.folds,expected.motion.folds);
      assert.deepEqual(actual.affine,expected.affine);
      assert.equal(actual.motion.matrices,null);
      assert.equal(expected.motion.matrices.length,mesh.triangles.length);
      assert.equal(actual.motion===source.motion,materialToSource===unit&&base===unit&&!!source.motion);
      assert.notEqual(actual.posedVertices,source===sources[0]?sources[1].points:sources[0].points);
    }
  }
});
