import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {elbowFixture} from './test_elbow_fixture.mjs';
import {jointArc} from './skin-joint-arc.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {bindForms} from './blend-forms.mjs';
import {cageBasis} from './skin-surface.mjs';
import {bindFoldGuard,protectSurface} from './skin-fold-guard.mjs';
import {sampleSurface} from './surface-plan.mjs';
import {unit,invert} from './geometry.mjs';
import {documentSession} from './model.mjs';

test('A06 · 三层袖口从负 120° 到正 120°，肩线、腕口、旧关键形及全部面保留',()=>{
  const model=elbowFixture(false),{rig}=model,solve=makeSkeleton(rig),root=[1,0,0,1,25,50];
  const records=rig.skins.filter(s=>s.mesh).map(skin=>({skin,root,rootInverse:invert(root),forms:bindForms(rig,skin.target),
    basis:cageBasis(skin.mesh),guard:bindFoldGuard(skin),rest:skin.mesh.vertices}));
  const original=structuredClone(rig),report={layers:records.length,poses:0,faces:0,before:0,after:0,minimumRatio:1,maxCorrection:0};
  for(let bend=-120;bend<=120;bend++){
    const pose={...model.pose,bend,turn:-bend/4,smile:Math.abs(bend/120)},skeleton=solve(pose);
    let first;
    for(const r of records){
      const result=sampleSurface(r,pose,skeleton,unit,{controls:new Map()});
      const raw=result.posedVertices,guard=protectSurface(r,result);
      const {before,minimumAfter,maxDisplacement,unresolved}=guard;
      report.before+=before;report.after+=result.motion.folds.length;
      report.faces+=r.skin.mesh.triangles.length;
      report.minimumRatio=Math.min(report.minimumRatio,minimumAfter);
      report.maxCorrection=Math.max(report.maxCorrection,maxDisplacement);
      assert.deepEqual(unresolved,[],String(bend));
      assert.equal(result.motion.matrices.length,r.skin.mesh.triangles.length);
      for(const i of r.skin.foldGuard.pins)assert.deepEqual(raw[i],result.posedVertices[i]);
      if(first)assert.deepEqual(result.posedVertices,first);
      first=result.posedVertices;
    }
    report.poses++;
  }
  assert.ok(report.before>0);assert.equal(report.after,0);assert.ok(report.minimumRatio>.0399);
  assert.deepEqual(rig,original);
  const session=documentSession(model);
  session.dispatch({op:'undo'});session.dispatch({op:'redo'});assert.deepEqual(rig,original);
  for(const {skin} of records){
    for(const i of skin.weightLocks.upper)assert.equal(skin.vertexWeights[i].upper,1);
    for(const row of skin.vertexWeights)assert.ok(Math.abs(1-row.upper-row.lower)<1e-10);
  }
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
  console.log(report);
});

test('A06 · 无法移动的翻面仍列入诊断，禁止伪造面或更改原顶点',()=>{
  const mesh={vertices:[[0,0],[1,0],[0,1]],triangles:[[0,1,2]]};
  const input=[[0,0],[1,0],[0,-1]],guard=bindFoldGuard({mesh,foldGuard:{pins:[0,1,2]}});
  const {points,report}=guard(input);
  assert.deepEqual(points,input);assert.deepEqual(report.unresolved,[0]);assert.equal(report.minimumAfter,-1);
});

test('A06 · 独立弧弯方案保留首尾，内外缝按切线弯折，正负方向一致',()=>{
  const m=elbowFixture(),rig=m.rig,solve=makeSkeleton(rig),root=[1,0,0,1,25,50],skin=rig.skins.find(s=>s.id==='woven');
  const r={root,rootInverse:invert(root),skin,forms:bindForms(rig,skin.target),basis:cageBasis(skin.mesh),rest:skin.mesh.vertices,
    guard:bindFoldGuard(skin)};
  r.bend=jointArc(r,rig.bones);
  for(let bend=-120;bend<=120;bend++){
    const pose={...m.pose,bend,smile:Math.max(bend/120,0)},skeleton=solve(pose);
    const args={controls:new Map()},out=sampleSurface(r,pose,skeleton,unit,args);
    const linear=sampleSurface({...r,bend:null},pose,skeleton,unit,args);
    const status=protectSurface(r,out);
    assert.equal(status.before,0);assert.equal(out.motion.folds.length,0);
    for(const i of skin.foldGuard.pins)assert.deepEqual(out.posedVertices[i],linear.posedVertices[i]);
    if(!bend)assert.deepEqual(out.posedVertices,linear.posedVertices);
  }
});
