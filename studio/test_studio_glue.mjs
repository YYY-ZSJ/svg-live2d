import test from 'node:test';
import assert from 'node:assert/strict';
import {at,unit} from './geometry.mjs';
import {bindSharedEdges} from './skin-shared-edge.mjs';
import {solveGlue} from './skin-glue.mjs';
import {seamFixture,seamRule} from './test_modeling_seam_fixture.mjs';
import {documentSession} from './model.mjs';

function pair(param,settings={}){
  const model=seamFixture(),session=documentSession(model),rule={...seamRule,parameter:'swing',mode:'both',...settings};
  session.dispatch({op:'seam.set',value:rule});
  const records=model.rig.skins.map((skin,i)=>({id:skin.target,skin,root:[1,0,0,1,...(i?[87,47]:[75,53])]}));
  bindSharedEdges(model.rig,new Map(records.map(r=>[r.id,r])));
  const [a,b]=records,frames=new Map(),report={};
  for(const r of records){
    const base=[...r.root];if(r===b)base[5]+=8;
    frames.set(r,{base,result:{posedVertices:r.skin.mesh.vertices.map(p=>[...p])}});
  }
  solveGlue(a.glue,frames,{swing:param},report);
  const sample=(r,i)=>at(frames.get(r).base,frames.get(r).result.posedVertices[i]);
  return {a:i=>sample(a,i+14),b:i=>sample(b,i),frames,report:report.waist,model,session};
}

test('L05 · 双侧等权、主导权、保留端与参数驱动开口互相独立',()=>{
  const rest=pair(0),half=pair(.5),joined=pair(1);
  for(let i=0;i<7;i++){
    assert.equal(rest.a(i)[1]+8,rest.b(i)[1]);
    assert.equal(half.a(i)[1]+4,half.b(i)[1]);
    assert.deepEqual(joined.a(i),joined.b(i));
    assert.equal(joined.a(i)[1],rest.a(i)[1]+4);
  }
  const custom={sourceWeights:[1,.75,0,.5,.5,.5,.5],targetWeights:[0,.25,1,.5,.5,.5,.5],minimums:[1,0,0,0,0,0,0]};
  const open=pair(0,custom),closed=pair(1,custom);
  assert.deepEqual(open.a(0),open.b(0));assert.deepEqual(open.b(6),rest.b(6));
  assert.deepEqual(closed.a(0),rest.a(0));assert.equal(closed.a(1)[1],rest.a(1)[1]+2);
  assert.deepEqual(closed.a(2),rest.b(2));assert.equal(closed.report.residualErrorPx,0);
  assert.throws(()=>pair(.5,{sourceWeights:[.1]}),/数量/);
  assert.throws(()=>pair(.5,{targetInfluence:[1.2]}),/胶合/);
});

test('L05 · 邻域可画，单次提交、撤销和重做保留两侧网格原始位置',()=>{
  const {frames,model,session,report}=pair(1,{sourceInfluence:Array(21).fill(0),targetInfluence:Array(28).fill(1)});
  const [a,b]=[...frames.values()].map(f=>f.result.posedVertices);
  assert.deepEqual(a.slice(0,14),model.rig.skins[0].mesh.vertices.slice(0,14));
  assert.notDeepEqual(b[7],model.rig.skins[1].mesh.vertices[7]);
  assert.deepEqual(b[27],model.rig.skins[1].mesh.vertices[27]);
  assert.equal(report.finalGapPx,0);
  session.dispatch({op:'undo'});assert.equal(model.rig.sharedEdges,undefined);
  session.dispatch({op:'redo'});assert.equal(model.rig.sharedEdges[0].mode,'both');
});

test('L05 · 三片衣料共用角点，约束收敛且未重复施加部分松开权重',()=>{
  const base=seamFixture(),skin=base.rig.skins[0],items=['left','center','right'].map((id,i)=>({
    skin:{...skin,id,target:id},root:unit,id,i
  }));
  const rig={skins:items.map(r=>r.skin),sharedEdges:[0,1].map(i=>({id:'s'+i,source:items[i].id,target:items[i+1].id,
    mode:'both',sourceEdge:[0,1],targetEdge:[0,1],weights:[1,.5]}))};
  bindSharedEdges(rig,new Map(items.map(r=>[r.id,r])));
  const frames=new Map(items.map(r=>[r,{base:[1,0,0,1,0,r.i*3],result:{posedVertices:r.skin.mesh.vertices}}]));
  const report={};solveGlue(items[0].glue,frames,{},report);
  for(const r of Object.values(report)){
    assert.ok(Math.abs(r.finalGapPx-1.5)<1e-7);assert.ok(r.residualErrorPx<1e-7);
  }
});
