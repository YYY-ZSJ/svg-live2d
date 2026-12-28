import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {expressionLesson} from './example-expression.mjs';
import {hairWarpFixture,warpFixture} from './test_warp_fixture.mjs';
import {brushWarp} from './warp-edit.mjs';
import {warpCoverage} from './warp-coverage.mjs';
import {at,invert} from './geometry.mjs';
import {warpedMaterial} from './modeling-warp-material.mjs';
import {makeDeformers} from './modeling-deformers.mjs';

test('L04 · 连续三种软笔刷按路程采样，稀疏事件与密集事件一致',()=>{
  const d=warpFixture().rig.deformers[0];
  for(const mode of ['move','inflate','smooth']){
    const sample=path=>brushWarp(d,{mode,path,at:[1,1],radius:18,strength:.6}).keys.at(-1).value.offsets;
    const a=sample([[2,2],[76,2]]),b=sample(Array.from({length:75},(_,i)=>[2+i,2]));
    assert.deepEqual(a,b);
    assert.notDeepEqual(a,d.keys.at(-1).value.offsets);
    assert.deepEqual(a[14],d.keys.at(-1).value.offsets[14]);
  }
});

test('L04 · 子格超出父格时自动向上扩一格，九个姿态与编辑历史都可追踪',()=>{
  const m=warpFixture(),s=documentSession(m),current=()=>m.rig.deformers[0],samples=()=>current().keys.map(({at:[turn,bend]})=>
    makeDeformers(m.rig).solve({turn,bend,smile:1}).get('child').project([40,49]));
  const before=samples(),{outside,grow}=warpCoverage(m,current());
  assert.ok(outside.length);assert.deepEqual(grow,{top:1,left:0,right:0,bottom:0});
  s.dispatch({op:'deformer.grow',id:'parent',...grow});
  assert.deepEqual(before,samples());assert.equal(warpCoverage(m,current()).outside.length,0);
  const saved=structuredClone(current());
  s.dispatch({op:'deformer.brush',id:'parent',path:[[30,0],[32,6],[46,6]],radius:22,mode:'move',at:[1,1]});
  assert.deepEqual(current().keys.slice(0,-1),saved.keys.slice(0,-1));
  assert.notDeepEqual(current().keys.at(-1),saved.keys.at(-1));
  s.dispatch({op:'undo'});assert.deepEqual(current(),saved);
});

test('L04 · 两侧眉毛自身的喜悦关键形越界，扩边前后每个格点与 30 个顶点不变',()=>{
  const m=expressionLesson(),s=documentSession(m),current=()=>m.rig.deformers[0];
  const {outside,grow}=warpCoverage(m,current());
  assert.deepEqual(grow,{top:1,right:0,left:0,bottom:0});
  assert.deepEqual(new Set(outside.map(v=>v.target)),new Set(['brow0','brow1']));
  for(const p of outside)assert.deepEqual(p.values,{joy:1});
  function sample(){
    const group=makeDeformers(m.rig);
    return current().keys.flatMap(({at:[yaw,pitch]})=>[0,.5,1].flatMap(joy=>{
      const pose={...m.pose,yaw,pitch,joy},control=group.solve(pose).get('forehead');
      return warpCoverage(m,current(),pose).current.map(control.project);
    }));
  }
  const before=sample();assert.equal(before.length,810);
  s.dispatch({op:'deformer.grow',id:'forehead',...grow});
  assert.deepEqual(sample(),before);
  assert.deepEqual(warpCoverage(m,current()).outside,[]);
});

test('L04 · 曲线面虽无独立蒙皮仍检查驱动两端，包含分叉父段',()=>{
  const m=hairWarpFixture(),s=documentSession(m),value=m.rig.deformers[0];
  const q=warpCoverage(m,m.rig.deformers[0]);
  assert.equal(q.count,3);assert.ok(q.current.length>=44);
  assert.ok(q.grow.top>0&&q.grow.bottom>0);
  assert.deepEqual(new Set(q.outside.map(o=>o.values.wind)),new Set([-1,1]));
  s.dispatch({op:'deformer.grow',id:value.id,...q.grow});
  assert.deepEqual(warpCoverage(m,m.rig.deformers[0]).outside,[]);
});

test('L04 · 编辑态材料真实位置与最终子格相同，旋转、剪切和镜像不误报翻面',()=>{
  const model=warpFixture(),parent=model.rig.deformers[0];
  model.rig.forms=[];
  for(const frame of [[1,0,0,1,25,50],[-1,0,0,1,126,49],[.96,.32,-.18,1.05,25,35]]){
    parent.frame=frame;
    const group=makeDeformers(model.rig);
    for(const {at:[turn,bend],value} of parent.keys)for(const smile of [0,1]){
      const pose={turn,bend,smile};
      const {materials}=warpCoverage(model,parent,pose);
      assert.equal(materials.length,1);
      const m=materials[0],matrix=invert(m.toLocal);
      const {deltas,flips}=warpedMaterial(m,parent.grid,value.offsets);
      assert.deepEqual(flips,[]);
      const child=group.solve(pose).get('child');
      m.mesh.vertices.forEach(([x,y],i)=>{
        const point=at(matrix,[x,y]),expected=child.project(point);
        const [a,b]=at(frame,at(matrix,[x+deltas[i][0],y+deltas[i][1]]));
        assert.ok(Math.hypot(a-expected[0],b-expected[1])<1e-8);
      });
    }
  }
});

test('L04 · 折叠一面、压扁一面与正常的镜面输入分别计数',()=>{
  const mesh={vertices:[[0,0],[1,0],[0,1],[1,1]],triangles:[[0,1,2],[1,3,2]]};
  const grid={bounds:[0,0,1,1],cols:1,rows:1};
  const material={mesh,points:mesh.vertices,toLocal:[1,0,0,1,0,0]};
  for(const x of [0,.5,1,1.2]){
    const edits=[[x,0],[0,0],[0,0],[0,0]];
    const result=warpedMaterial(material,grid,edits);
    assert.equal(result.flips.length,Number(x>=1));
    assert.deepEqual(result.deltas,edits);
  }
  const reversed={...material,points:mesh.vertices.map(([x,y])=>[1-x,y])};
  assert.equal(warpedMaterial(reversed,grid).flips.length,0);
});
