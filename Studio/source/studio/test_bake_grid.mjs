import assert from 'node:assert/strict';
import test from 'node:test';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {captureTimeline} from './capture-timeline.mjs';
import {sampleMotion} from './motion-runtime.mjs';
import {sampleFinal} from './final-pose.mjs';
import {sampleTrack} from './value-curve.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

function project(){
  const s=documentSession(blankProject('hold',140,100));
  s.dispatch({op:'param.set',id:'turn',value:{min:-100,max:100}});
  return s;
}

function check(s,times,{from=0,to=2}={}){
  const m=s.model;
  const options={from,to,fps:23,channels:['turn'],protectChanges:true,tolerance:.001};
  s.dispatch({op:'motion-bake',id:'take',...options});
  const keys=m.animation.clips.at(-1).tracks.turn;
  for(const t of times)for(const dt of [-1e-7,0,1e-7]){
    const u=t+dt;
    if(u<from||u>to)continue;
    const expected=sampleMotion(m,u).turn,actual=sampleTrack(keys,u-from);
    assert.ok(Math.abs(actual-expected)<.001,`${u} expected ${expected}, got ${actual}`);
  }
  return keys;
}

test('A08 · 保护正反阶跃、极短变换及截取区间的边界',()=>{
  const s=project();
  s.dispatch({op:'track',name:'turn',keys:[[0,5,'step'],[.341,65,'step'],[.34104,-10,'linear'],[.996,20,'inverseStep'],[1.28,3]]});
  const keys=check(s,[.1,.341,.34104,.996,1.28,1.5],{from:.1,to:1.5});
  for(const curve of ['step','inverseStep'])assert.ok(keys.some(k=>k[2]===curve));
});

test('A08 · 倒放循环片段按实际入口与出口截断，事件权重不截断姿态',()=>{
  const s=project();
  s.dispatch({op:'motion-clip',id:'nod',duration:.5,tracks:{turn:[[0,11,'step'],[.125,53,'step'],[.44,67]]}});
  s.dispatch({op:'motion-layer',id:'reverse',clip:'nod',rate:-2,offset:.5,start:.03,end:1.32,loop:true,
    weight:.6,eventMinWeight:.8});
  check(s,[.03,.06,.2175,.28,.31,.4675,.78,1.03,1.2175,1.32]);
});

test('A08 · 保持帧不会改变常规时间轴采样，也不从外部录制文件补造姿态',()=>{
  const s=project(),m=s.model;
  const frames=[{time:0,pose:{turn:1}},{time:.35,pose:{turn:7}},{time:1,pose:{turn:2}}];
  s.dispatch({op:'motion-bake',frames,id:'take',protectChanges:true,channels:['turn']});
  assert.deepEqual(m.animation.clips.at(-1).tracks.turn.map(k=>k[0]),[0,.35,1]);
  assert.equal(captureTimeline(m,{from:.3,to:1.3,fps:30}).length,31);
  frames[0].hold='invalid';
  assert.throws(()=>s.dispatch({op:'motion-bake',frames,id:'broken',channels:['turn']}),/保持/);
  assert.equal(m.animation.clips.length,1);
});

test('A08 · 传入单精度属性时保留可写时码',()=>{
  const m=modelingFixture();m.animation={duration:1,loop:false,tracks:{}};
  m.rig.parameters.turn={...m.rig.parameters.turn,timePrecision:'float32'};
  const s=documentSession(m);
  s.dispatch({op:'track',name:'turn',keys:[[0,0,'step'],[.3,50,'step'],[.7,0]]});
  const keys=check(s,[Math.fround(.3),Math.fround(.7)],{to:1});
  assert.ok(keys.every((k,i)=>!i||Math.fround(k[0])>Math.fround(keys[i-1][0])));
});

test('S01 / A08 · 未落在整帧的 IK 弯向开关保留实际的淡入和淡出切点',()=>{
  for(const fadeCurve of ['linear','sine']){
    const m=modelingFixture(),bones=['upper','lower'];
    m.animation={duration:2,loop:false,tracks:{}};
    const s=documentSession(m),weight=.85;
    s.dispatch({op:'constraint.set',value:{id:'aim',type:'ik',bones,target:[90,80],mix:1,bend:1}});
    s.dispatch({op:'motion-clip',id:'reverse',duration:2,propertyTracks:[
      {id:'bend',kind:'constraint',target:'aim',channel:'bend',keys:[[0,-1]]}]});
    s.dispatch({op:'motion-layer',id:'change',clip:'reverse',start:.013,end:1.717,fadeIn:.293,fadeOut:.407,weight,fadeCurve});
    s.dispatch({op:'motion-bake',id:'take',bones,protectChanges:true,boneTolerance:.04});
    const keys=m.animation.clips.at(-1).propertyTracks.find(r=>r.target==='lower').keys;
    const edge=fadeCurve==='linear'?.5/weight:Math.acos(1-1/weight)/Math.PI;
    for(const t of [.013+.293*edge,1.717-.407*edge])for(const dt of [-1e-7,0,1e-7]){
      const from=t+dt,source=captureTimeline(m,{bones,from,to:from+.005})[0].bones.lower;
      assert.deepEqual(sampleFinal(keys,'world',from),source);
    }
  }
});

test('S06 / A08 · 23 fps 导出时保护离散弹簧的非整帧受力及复位',()=>{
  const m=modelingFixture(),bones=['lower'],rate=37.5;
  m.animation={duration:1,loop:false,tracks:{}};
  const s=documentSession(m);
  s.dispatch({op:'constraint.set',value:{id:'drag',type:'physics',solver:'steps',rate,
    bone:'lower',xMix:1,yMix:.5,wind:1850,gravity:700,stiffness:95,retention:.89}});
  s.dispatch({op:'property-set',id:'drop',value:{kind:'constraint',target:'drag',channel:'reset',keys:[[.417,1,'step']]}});
  s.dispatch({op:'motion-bake',id:'take',bones,fps:23,protectChanges:true,boneTolerance:.001});
  const keys=m.animation.clips.at(-1).propertyTracks.find(r=>r.target==='lower').keys;
  const times=[.417,...Array.from({length:37},(_,i)=>(i+1)/rate)];
  for(const t of times)for(const dt of [-1e-7,0,1e-7]){
    const from=t+dt,source=captureTimeline(m,{bones,from,to:from+.001})[0].bones.lower;
    const sample=sampleFinal(keys,'world',from);
    sample.forEach((v,j)=>assert.ok(Math.abs(v-source[j])<.001,from+' '+j+' '+v+' '+source[j]));
  }
});
