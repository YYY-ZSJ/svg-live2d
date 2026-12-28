import test from 'node:test';
import assert from 'node:assert/strict';
import {captureLibrary,importLibrary} from './binding-template.mjs';
import {documentSession} from './model.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {materialSampler} from './material-model.mjs';
import {strike} from './example-strike.mjs';
import {blankProject} from './project-settings.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {boneWorld} from './skeleton-transform.mjs';
import {unit,at} from './geometry.mjs';

const measure=()=>[149,128,81,46];
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' ≠ '+y);

test('A09 · 主轴键存为模板，完整回锋动作、修形、混合、事件和画序在目标重放 241 刻',()=>{
  const a=strike(),b=strike(),source=structuredClone(a);
  const data=captureLibrary(a,{master:true},measure);
  b.animation={duration:1,loop:false,tracks:{}};
  const s=documentSession(b),initial=structuredClone(b);
  const {command,skipped}=importLibrary(b,s.index,JSON.parse(JSON.stringify(data)),measure,{});
  assert.deepEqual(skipped,[]);s.dispatch(command);
  const [clip]=b.animation.clips;
  assert.equal(clip.propertyTracks.length,a.animation.propertyTracks.length);
  assert.deepEqual(clip.materials,a.animation.materials);
  assert.deepEqual(clip.events,a.animation.events);
  s.dispatch({op:'motion-layer',id:'action',clip:clip.id});
  a.animation.loop=false;
  const [left,right]=[a,b].map(m=>createInstance(loadModel(m)));
  const [ca,cb]=[a,b].map(materialSampler);
  for(let i=0;i<=240;i++){
    const dt=i?1/240:0,t=i/240,ctx={animation:true,time:t};
    const p=left.update(dt).modeling,q=right.update(dt).modeling;
    assert.deepEqual(p.slots,q.slots);assert.deepEqual(p.slotTints,q.slotTints);
    assert.deepEqual(p.properties.orders,q.properties.orders);
    assert.deepEqual(p.properties.deforms,q.properties.deforms);
    for(const [name,bone] of Object.entries(p.bones))bone.forEach((v,k)=>near(v,q.bones[name][k]));
    const flash=cb({},ctx).get('sword');
    ca({},ctx).get('sword').forEach((v,k)=>near(v,flash[k]));
  }
  left.dispose();right.dispose();
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});
  assert.deepEqual(b.rig,initial.rig);assert.deepEqual(b.animation,initial.animation);
  a.animation.loop=true;assert.deepEqual(a,source);
});

test('A09 · 混合原点、增益和左右眼关联键映射，目标参数范围不对称，保留逐轨淡入',()=>{
  const rule=mode=>({mode,gain:1,origin:0});
  const a=blankProject('甲',100,100),b=blankProject('乙',200,200);
  const ids=['eyes','mouth','roll'],dest=['blink','open','turn'];
  const values=[.75,.31,.68],map=v=>2+4*v;
  for(const [i,id] of ids.entries()){
    a.rig.parameters[id]={min:0,max:1,default:.5};a.pose[id]=values[i];
    b.rig.parameters[dest[i]]={min:2,max:6,default:4};b.pose[dest[i]]=map(values[i]);
  }
  const mix={loop:false,fadeIn:.44,fadeOut:.38,effects:{EyeBlink:[[0,.2],[1,.9]]},channels:{
    eyes:{...rule('override'),partner:{...rule('override'),keys:[[0,.4],[1,.8]],fadeIn:.16},effect:'EyeBlink'},
    mouth:rule('add'),roll:rule('multiply')}};
  const tracks={eyes:[[0,.1],[1,.9]],mouth:[[0,-.1],[1,.35]],roll:[[0,.5],[1,1.1]]};
  const first=documentSession(a);
  first.dispatch({op:'motion-clip',id:'look',duration:1,tracks,mix});
  first.dispatch({op:'motion-layer',clip:'look',id:'play',end:1});
  const library=captureLibrary(a,{clips:['look']},measure);
  const target=documentSession(b),options={parameters:Object.fromEntries(ids.map((id,i)=>[id,dest[i]]))};
  const {command,skipped}=importLibrary(b,target.index,library,measure,options);
  assert.deepEqual(skipped,[]);target.dispatch(command);
  target.dispatch({op:'motion-layer',clip:'copy-look',id:'play',end:1});
  for(let i=0;i<=240;i++){
    const p=sampleAuthoredMotion(a,i/240),q=sampleAuthoredMotion(b,i/240);
    ids.forEach((id,j)=>near(map(p[id]),q[dest[j]]));
  }
  assert.deepEqual(JSON.parse(JSON.stringify(b.animation.clips[0].mix.effects)),mix.effects);
  assert.equal(b.animation.clips[0].mix.channels.blink.partner.fadeIn,.16);
});

test('A09 · 两倍镜像最终世界矩阵可独立播放，保留烘焙标识，目标未匹配时列出轨名',()=>{
  const a=modelingFixture(),b=modelingFixture(),s=documentSession(a);
  const pose=(x,y,angle)=>boneWorld(unit,unit,{x,y,angle,scaleX:1,scaleY:1,shear:0});
  const keys=[[0,pose(74,50,0)],[.5,pose(85,38,55)],[1,pose(69,31,75)]];
  const final={id:'elbow',kind:'final',target:'lower',channel:'world',keys};
  const slot={id:'cloth',kind:'slot',target:'wardrobe',channel:'attachment',keys:[[0,'navy'],[1,'ochre']]};
  s.dispatch({op:'motion-clip',id:'baked',duration:1,baked:true,tracks:{},propertyTracks:[final,slot]});
  const library=captureLibrary(a,{clips:['baked'],bones:['upper','lower']},measure);
  b.view=[10,5,400,240];b.rig={parameters:{},surfaces:[],strands:[],eyes:[],occlusion:[]};
  b.pose={};b.animation={duration:1,tracks:{}};
  const dest=documentSession(b);
  const result=importLibrary(b,dest.index,library,measure,{mirror:true,createParameters:true});
  assert.equal(result.skipped.length,1);assert.match(result.skipped[0],/cloth.*wardrobe/);
  dest.dispatch(result.command);
  const [clip]=b.animation.clips;
  assert.ok(clip.baked);
  for(const [i,[t,world]] of clip.propertyTracks[0].keys.entries()){
    const [x,y]=at(keys[i][1],[49,0]),[u,v]=at(world,[98,0]);
    near(t,keys[i][0]);near(u,410-2*x);near(v,5+2*y);
  }
});
