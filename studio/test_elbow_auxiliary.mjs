import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {at,invert,mul,unit} from './geometry.mjs';
import {documentSession} from './model.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {cageBasis} from './skin-surface.mjs';
import {bindFoldGuard,protectSurface} from './skin-fold-guard.mjs';
import {jointArc} from './skin-joint-arc.mjs';
import {splitData,refinePositions,interpolate} from './skin-refinement.mjs';
import {sampleSurface} from './surface-plan.mjs';
import {brushCommands} from './weight-stroke.mjs';
import {anchoredElbow} from './test_elbow_fixture.mjs';

function record(skin,bones){
  const root=[1,0,0,1,25,50],r={skin,root,rootInverse:invert(root),forms:[],
    basis:cageBasis(skin.mesh),guard:bindFoldGuard(skin),rest:skin.mesh.vertices};
  return {...r,bend:jointArc(r,bones)};
}

function prepared(keepPins){
  const model=anchoredElbow(),session=documentSession(model),{rig}=model;
  const original=structuredClone(rig.skins.find(s=>s.id==='woven'));
  const brush={op:'skin.brush',bone:'shade',id:'woven',mode:'set',weight:.8,feather:.5,path:[[-3,0],[104,0]],radius:3,keepPins};
  session.dispatch(brushCommands(model,brush,['lining','trim']));
  const rows=rig.skins.filter(s=>s.mesh).map(s=>record(s,rig.bones));
  for(const {skin} of rows){
    assert.equal(skin.vertexWeights.filter(v=>v.shade).length,keepPins?9:10);
    assert.equal(skin.vertexWeights[22].upper,1);
    if(keepPins)assert.deepEqual(skin.vertexWeights[32],original.vertexWeights[32]);
  }
  return {rows,base:record(original,rig.bones),solve:makeSkeleton(rig),neutral:model.pose};
}

function sweep(keepPins){
  const {rows,base,solve,neutral}=prepared(keepPins),args={controls:new Map()};
  const report={keepPins,poses:0,faces:0,inputs:0,unresolved:0,after:0,minimum:1,maxCorrection:0,peakStep:0,maxMixError:0};
  let previous;report.recoveredPoses=0;
  for(let bend=-120;bend<=120;bend++){
    const pose={...neutral,bend,turn:-bend/4},skeleton=solve(pose);
    const reference=sampleSurface(base,pose,skeleton,unit,args).posedVertices;
    const extra=mul(base.rootInverse,mul(skeleton.delta.get('shade'),base.root));
    let shared;
    for(const r of rows){
      const result=sampleSurface(r,pose,skeleton,unit,args);
      const raw=result.posedVertices;
      raw.forEach(([x,y],i)=>{
        const w=r.skin.vertexWeights[i].shade??0,[a,b]=at(extra,r.rest[i]),[u,v]=reference[i];
        const d=Math.hypot(x-((1-w)*u+w*a),y-((1-w)*v+w*b));
        report.maxMixError=Math.max(report.maxMixError,d);
      });
      const state=protectSurface(r,result),after=result.posedVertices;
      for(const i of r.skin.foldGuard.pins)assert.deepEqual(raw[i],after[i]);
      if(shared)assert.deepEqual(after,shared);
      shared=after;
      if(r===rows[0]&&state.recoverySteps)report.recoveredPoses++;
      report.faces+=r.skin.mesh.triangles.length;
      report.inputs+=state.before;
      report.unresolved+=state.unresolved.length;
      report.after+=result.motion.folds.length;
      report.minimum=Math.min(report.minimum,state.minimumAfter);
      report.maxCorrection=Math.max(report.maxCorrection,state.maxDisplacement);
    }
    if(previous)for(const [i,[x,y]] of shared.entries()){
      report.peakStep=Math.max(report.peakStep,Math.hypot(x-previous[i][0],y-previous[i][1]));
    }
    previous=shared;report.poses++;
  }
  return report;
}

test('A06 · 第三骨固定在世界空间，三片沿同一材料线同步刷权重',()=>{
  const cases=[sweep(true),sweep(false)];
  console.log(cases);
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(cases,null,2)+'\n');
  for(const report of cases){
    assert.equal(report.faces,57840);
    assert.ok(report.maxMixError<1e-10);
    assert.equal(report.unresolved,0);assert.equal(report.after,0);
    assert.ok(report.minimum>=.04-1e-6);
  }
  assert.equal(cases[0].recoveredPoses,0);
  assert.ok(cases[1].recoveredPoses>0);
});

test('A06 · 圆弧之外保留分骨静止点和动画修形',()=>{
  const {rows,solve,neutral}=prepared(true),r=rows[0],vertex=27;
  const pose={...neutral,bend:-114,turn:27},skeleton=solve(pose),controls=new Map();
  const [x,y]=sampleSurface(r,pose,skeleton,unit,{controls}).posedVertices[vertex];
  r.skin.bindOffsets=r.rest.map(()=>({shade:[1,-2]}));
  const offsets=r.rest.map(()=>[0,0,{shade:[2,1]}]);
  const [u,v]=sampleSurface(r,pose,skeleton,unit,{controls,offsets}).posedVertices[vertex];
  assert.ok(Math.hypot(u-x-2.4,v-y+.8)<1e-9);
});

test('A06 · 二次求解保留固定点、插值点、输入值，重复求值结果相同',()=>{
  const {rows,solve,neutral}=prepared(false),r=rows[0];
  const pose={...neutral,bend:120,turn:-30};
  const raw=sampleSurface(r,pose,solve(pose),unit,{controls:new Map()}).posedVertices;
  const cells=r.skin.mesh.triangles.slice(),tri=cells[38],[a,b,c]=tri,i=raw.length;
  const weights=[.2,.4,.4];
  cells.splice(38,1,[a,b,i],[b,c,i],[c,a,i]);
  const source=splitData(r.skin,cells,tri,weights);
  for(const factor of [.1,1,10]){
    const scale=p=>p.map(v=>v*factor),mesh={...source.mesh,vertices:source.mesh.vertices.map(scale)};
    const guard=bindFoldGuard({...source,mesh});
    const input=refinePositions(mesh,raw.map(scale)),before=structuredClone(input);
    const {points,report}=guard(input);
    assert.deepEqual(input,before);assert.deepEqual(points,guard(input).points);
    assert.ok(report.recoverySteps>0);assert.deepEqual(report.unresolved,[]);
    assert.deepEqual(points[i],interpolate(points,tri,weights));
    for(const n of source.foldGuard.pins)assert.deepEqual(points[n],input[n]);
  }
});
