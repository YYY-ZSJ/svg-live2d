import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {documentSession} from './model.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {planEdits} from './ai-edit.mjs';
import {planDynamics,dynamicsHelp} from './ai-dynamics.mjs';

function example(name){
  const read=suffix=>JSON.parse(fs.readFileSync(new URL('./examples/ai-'+name+'.'+suffix+'.json',import.meta.url)));
  return {s:documentSession(read('svgrig')),request:read('rig')};
}
function diff(a,b,times){
  const [before,after]=[a,b].map(m=>createInstance(loadModel(m),{physicsClock:'timeline'}));
  let max=0;
  for(const time of times){
    const [x,y]=[before,after].map(actor=>actor.seek(time).modeling);
    for(const {id,length} of a.rig.bones)
      max=Math.max(max,boneDeviation(x.bones[id],y.bones[id],length));
  }
  return max;
}
function operation(model,spec){
  const commands=[];
  const report=planDynamics(model,spec,c=>commands.push(c));
  const result=documentSession({...model}).preview({op:'batch',commands});
  return {model:result.model,commands,report};
}

test('AI 多段跟随 · 运动挂点与三节丝带一次成形，可重开、切回原驱动和整批撤销',()=>{
  const {s,request}=example('ribbon'),initial=structuredClone(s.model);
  assert.deepEqual(request.dynamics,dynamicsHelp.example.dynamics);
  const {command,preview,checkRig}=planEdits(s,request);
  assert.deepEqual(s.model,initial);
  assert.equal(preview.dynamics.constraints,3);
  assert.equal(preview.dynamics.bake.checks,1441);
  assert.ok(preview.dynamics.bake.maxError<.1);
  const original=s.preview({...command,commands:command.commands.slice(0,-2)}).model;
  s.dispatch(command);
  const edited=documentSession(JSON.parse(JSON.stringify(s.model)));
  assert.ok(checkRig(edited.model).check.ok);
  const times=Array.from({length:301},(_,i)=>1.5*((i*71)%301)/300);
  assert.ok(diff(original,edited.model,times)<.1);
  assert.equal(edited.model.history.cursor,1);
  edited.dispatch({op:'motion-layer',id:'take-sway',enabled:false});
  assert.equal(diff(original,edited.model,[.2,.47,1.04,1.36]),0);
  edited.dispatch({op:'undo'});edited.dispatch({op:'undo'});
  assert.deepEqual(edited.model.rig,initial.rig);
  assert.deepEqual(edited.model.animation,initial.animation);
  edited.dispatch({op:'redo'});
  assert.deepEqual(edited.model.animation,s.model.animation);
});

for(const space of ['world','local']){
  test('AI 骨物理 · 前级 IK 与六个响应通道，截取 '+space+' 后交还原运动',()=>{
    const {s,request}=example('arm');
    s.dispatch(planEdits(s,request).command);
    const config={bones:'arm2',count:2,preset:'locks',channels:{x:.1,y:.15,angle:.8,scaleX:.15,scaleY:.1,shear:.08}};
    const src=operation(s.model,config);
    const bake={id:'take',space,from:.2,to:.8,fps:23,layer:true};
    const dest=operation(s.model,{...config,bake});
    assert.equal(dest.model.rig.constraints[0].id,'arm.ik');
    assert.equal(dest.model.rig.constraints[2].shearMix,.08);
    assert.equal(dest.model.animation.clips[0].propertyTracks[0].channel,space);
    assert.ok(diff(src.model,dest.model,[.1,.19,.8,.82,.95,1])<1e-8);
    assert.ok(diff(src.model,dest.model,[.55,.2,.71,.65,.237,.795])<.1);
  });
  test('AI 既有 IK · '+space+' 矩阵接管全部骨骼后仍可检查动目标',()=>{
    const {s,request}=example('arm');
    request.rig.strict=true;
    request.dynamics={bones:['arm1','arm2'],bake:{id:'all',space,layer:true}};
    const plan=planEdits(s,request),result=s.preview(plan.command);
    const {check}=plan.checkRig(result.model);
    assert.equal(check.ok,true);
    assert.ok(check.maxError>0&&check.maxError<.1);
    assert.equal(plan.preview.dynamics.constraints,0);
  });
}

test('AI 精度 · 23 fps 保护不足一毫秒的阶跃、反向阶跃和截取时钟',()=>{
  const {s,request}=example('arm');
  s.dispatch(planEdits(s,request).command);
  const row=s.model.animation.propertyTracks.find(r=>r.channel==='targetX');
  row.keys=[[0,130,'step'],[.341,95,'step'],[.34104,90,'inverseStep'],[.88,130]];
  const bake={id:'b',space:'local',from:.2,to:.95,fps:23,layer:true};
  const dest=operation(s.model,{bones:'arm2',count:2,bake});
  assert.ok(dest.report.bake.holds>=4);
  const times=[.341,.34104,.88].flatMap(t=>[t-1e-7,t,t+1e-7]);
  assert.ok(diff(s.model,dest.model,times)<.1);
});

test('AI 试算 · 片段默认独立、原始参数保留、失败不返回半套物理',()=>{
  const {s,request}=example('arm');
  s.dispatch(planEdits(s,request).command);
  const config={preset:'cape',bones:['arm1','arm2'],bake:{id:'free'}};
  const input={...s.model,version:1},prior=JSON.stringify(input);
  const result=operation(input,config);
  assert.equal(result.report.bake.layer,null);
  assert.equal(result.model.animation.layers?.length??0,0);
  assert.equal(JSON.stringify(input),prior);
  let emitted=0;
  for(const bad of [{count:4},{frequency:-1},{channels:{angle:5}},{bones:['arm2','arm1']},
     {bake:{id:'late',to:4}},{bake:{id:'tooTight',tolerance:0}}]){
    assert.throws(()=>planDynamics(input,{...config,...bad},()=>emitted++));
  }
  assert.equal(emitted,0);
  assert.equal(JSON.stringify(input),prior);
});
