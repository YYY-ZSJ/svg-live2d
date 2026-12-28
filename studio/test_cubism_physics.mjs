import assert from 'node:assert/strict';
import test from 'node:test';
import {blankProject} from './project-settings.mjs';
import {documentSession,sample} from './model.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {readExchangeZip} from './cubism-files.mjs';
import {exportAssets} from './cubism-assets.mjs';

const parameter=Id=>({Target:'Parameter',Id}),range=Maximum=>({Minimum:-Maximum,Maximum,Default:0});
const output=(Id,Type,Scale,Reflect)=>({Destination:parameter(Id),Type,VertexIndex:2,Scale,Weight:100,Reflect});
const source={Version:3,Meta:{EffectiveForces:{Wind:{X:.005,Y:0},Gravity:{X:0,Y:-1}},Fps:30},
  PhysicsSettings:[{Id:'Ring',Input:[
    {Source:parameter('ParamAngleX'),Type:'Angle',Weight:80,Reflect:false},
    {Source:parameter('stride'),Type:'X',Weight:60,Reflect:true}],
  Normalization:{Angle:range(30),Position:range(10)},
  Vertices:[{Position:{X:0,Y:0},Radius:0,Delay:0,Mobility:0,Acceleration:0},
    {Position:{X:0,Y:8},Radius:8,Delay:.62,Acceleration:1.7,Mobility:.73},
    {Position:{X:0,Y:18},Radius:10,Delay:.7,Acceleration:1.45,Mobility:.65}],
  Output:[output('swing','Angle',48,false),output('side','X',1.8,true)]}]};

function stage(){
  const m=blankProject('耳环',128,128);
  for(const [name,max] of Object.entries({yaw:1,stride:2,swing:80,side:90})){
    m.rig.parameters[name]={min:-max,max,default:0};
    m.pose[name]=0;
  }
  m.animation.duration=2;
  m.animation.tracks={yaw:[[0,-1],[.55,.7],[1,0],[2,-1]],stride:[[0,0],[1,2],[2,0]]};
  return documentSession(m);
}

test('物理设置 · 中间段、多路、反向和衰减可编辑，原生近似参数往返',async()=>{
  const a=stage(),b=stage(),r=prepareImport(a.model,'cubism-physics3',source);
  assert.deepEqual(r.report.losses,[]);
  a.dispatch(r.command);
  const c=a.model.rig.pendulums[0];
  assert.equal(c.inputs[0].gain,24);assert.equal(c.inputs[1].gain,3);
  assert.equal(c.segments[0].outputs.length,0);
  assert.equal(c.segments[1].outputs[0].channel,'relative');
  assert.equal(c.segments[1].outputs[1].gain,-1.8);
  const left=sample(a.model,.4),right=sample(a.model,.9);
  assert.ok(left.side<-5&&right.side>5&&left.swing<-10&&right.swing>5);
  const {data,report}=exportFormat(a.model,'cubism-physics3');
  assert.match(report.approximation,/小角度/);
  assert.equal(data.Meta.TotalInputCount,2);assert.equal(data.Meta.TotalOutputCount,2);assert.equal(data.Meta.VertexCount,3);
  b.dispatch(prepareImport(b.model,'cubism-physics3',data).command);
  for(let n=0;n<=120;n++){
    const p=sample(a.model,n/60),q=sample(b.model,n/60);
    for(const k of ['side','swing'])assert.ok(Math.abs(p[k]-q[k])<1e-7,k);
  }
  const raw=await readExchangeZip((await exportAssets(a.model)).file);
  const dest=stage(),all=prepareImport(dest.model,'cubism-model3',raw);
  assert.equal(all.report.physics.chains.length,1);dest.dispatch(all.command);
  dest.dispatch({op:'undo'});assert.equal(dest.model.rig.pendulums,undefined);
});

test('物理设置 · 输入缺失或反馈跳过整链，输出缺失保留其他通道，重名不覆盖',()=>{
  const s=stage(),data=structuredClone(source);
  const row=data.PhysicsSettings[0];
  row.Output.push(output('missing','X',.5,false));
  const result=prepareImport(s.model,'cubism-physics3',data);
  assert.match(result.report.losses.join(),/missing/);
  s.dispatch(result.command);
  assert.equal(prepareImport(s.model,'cubism-physics3',source).command,null);
  row.Id='again';row.Input[0].Source.Id='missing';
  assert.equal(prepareImport(s.model,'cubism-physics3',data).command,null);
  row.Input[0].Source.Id='swing';
  assert.match(prepareImport(stage().model,'cubism-physics3',data).report.losses.join(),/依赖/);
});
