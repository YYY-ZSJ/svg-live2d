import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {at} from './geometry.mjs';
import {parameterTrack} from './parameter-cycle.mjs';
import {motionRecorder} from './motion-recorder.mjs';
import {recordedClip,recordedTargets} from './motion-bake.mjs';

test('A08 · 十秒输入及摆链结果录制，减键后逐样本比较骨端与发梢，关闭后恢复',()=>{
  const m=modelingFixture(),s=documentSession(m);
  s.dispatch({op:'param.set',id:'tip',value:{min:-80,max:80}});
  s.dispatch({op:'pendulum.set',value:{id:'hair',input:'turn',segments:[{output:'tip',frequency:3}]}});
  const a=createInstance(loadModel(m)),ends=[];
  a.record(true);
  for(let i=0;i<=300;i++){
    a.input('head',{turn:20*Math.sin(i/30)});
    ends.push(at(a.update(i?1/30:0).modeling.bones.upper,[49,0]));
  }
  const frames=a.record(false),id='capture',tolerance=.05;
  s.dispatch({op:'motion-bake',id,frames,channels:['turn','tip'],tolerance});
  const clip=m.animation.clips.at(-1);
  assert.ok(clip.tracks.turn.length<100&&clip.tracks.tip.length<150);
  const b=createInstance(loadModel(m));b.play(0,id);
  for(let i=0;i<frames.length;i++){
    const r=b.update(i?1/30:0),end=at(r.modeling.bones.upper,[49,0]);
    assert.ok(Math.hypot(end[0]-ends[i][0],end[1]-ends[i][1])<.046,'骨端 '+i);
    assert.ok(Math.abs(r.pose.tip-frames[i].pose.tip)<=tolerance+1e-6,'发梢 '+i);
  }
  s.dispatch({op:'motion-key',clip:id,name:'tip',time:.1,value:-4});
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});
  assert.equal(m.rig.pendulums[0].id,'hair');assert.ok(!m.animation.clips?.length);
  a.dispose();b.dispose();
});

test('A08/X04 · 选择参数按时间取样，跳帧不插值，重复覆盖，结束保留末姿态',()=>{
  const m=modelingFixture(),actor=createInstance(loadModel(m));
  const channels=['turn'];
  actor.record(true,{channels,fps:24});
  channels.push('bend');
  actor.update(0);actor.input('head',{turn:13});actor.update(0);
  assert.equal(actor.recordedFrames,1);
  for(const dt of [.01,.034,.131,.013])actor.update(dt);
  assert.throws(()=>actor.seek(0),/回跳/);
  assert.equal(actor.recordedFrames,3);
  const frames=actor.record(false);
  assert.equal(actor.recordedFrames,0);
  assert.deepEqual(frames.map(f=>Math.round(f.time*1000)),[0,44,175,188]);
  assert.deepEqual(frames[0],{time:0,pose:{turn:13}});
  assert.ok(frames.every(f=>Object.keys(f.pose).join()==='turn'&&!f.bones&&!f.physics));
  const clip=recordedClip(m,{id:'take',frames,...recordedTargets(m,frames)});
  assert.deepEqual(Object.keys(clip.tracks),['turn']);
  assert.equal(clip.duration,actor.elapsed);
  assert.throws(()=>actor.record(true,{fps:Infinity}),/帧率/);
  assert.throws(()=>actor.record(true,{channels:['missing']}),/有效参数/);
  assert.throws(()=>actor.record(true,{channels:[]}),/有效参数/);
  actor.record(true,{channels:[],bones:true});actor.update(.03);
  const [poseOnly]=actor.record(false);
  assert.deepEqual(poseOnly.pose,{});assert.equal(poseOnly.bones.upper.length,6);
  actor.dispose();
});

test('A08/X04 · 十分钟模拟时钟，165 Hz 驱动和 30 Hz 保存不累积偏差',()=>{
  const take=motionRecorder({a:{},b:{}},{channels:['a'],fps:30});
  for(let i=0;i<=600*165;i++)take.capture(12+i/165,{pose:{a:i,b:-i}});
  const frames=take.finish(612);
  assert.equal(frames.length,18001);
  for(let j=0;j<frames.length;j++){
    const f=frames[j];
    assert.ok(Math.abs(f.time-12-j/30)<1/165);
    assert.equal(f.pose.a,Math.round((f.time-12)*165));
    assert.ok(!Object.hasOwn(f.pose,'b'));
  }
});

test('A08 · 识别已有参数、骨骼和惯性并标出外部目标，后续帧缺失应拒绝',()=>{
  const m=modelingFixture();
  m.rig.physics=[{id:'spring'}];
  const f={pose:{turn:0,foreign:1},bones:{upper:[],other:[]},physics:{spring:1}};
  const frames=[{time:0,...f},{time:1,pose:{}}];
  assert.deepEqual(recordedTargets(m,frames),{channels:['turn'],bones:['upper'],springs:['spring'],unknown:['foreign','other']});
  assert.throws(()=>recordedClip(m,{id:'bad',frames,channels:['turn']}),/缺失/);
});

test('A08 · 循环参数的减键按真实播放短弧检查，整圈、反向和跨缝不改向',()=>{
  const m=modelingFixture(),p=m.rig.parameters.turn={min:-180,max:180,repeat:true};
  const bake=values=>{
    const frames=values.map((turn,time)=>({time,pose:{turn}}));
    const keys=recordedClip(m,{id:'sweep',frames,channels:['turn'],tolerance:.001}).tracks.turn;
    for(const [t,v] of values.entries())assert.ok(Math.abs(parameterTrack(p,keys,t)-v)<.001);
    return keys;
  };
  assert.equal(bake([-170,-85,0,85,170]).length,3);
  assert.equal(bake([170,0,-170]).length,3);
  assert.equal(bake([-180,-90,0,90,180]).length,2);
  assert.equal(bake([180,90,0,-90,-180]).length,2);
  bake([170,175,180,-175,-170]);
  bake([170,175,-180,-175,-170]);
  bake(Array.from({length:241},(_,i)=>(i*11+90)%360-180));
});

test('A08 · 单精度键时钟上检查狭窄区间的实际回放误差',()=>{
  const m=modelingFixture(),p=m.rig.parameters.turn={min:-180,max:180,timePrecision:'float32'};
  const times=[0,512,Math.fround(512.00012),512.00025];
  const frames=times.map(time=>({time,pose:{turn:time<=512?0:20*(time-512)/(times[3]-512)}}));
  const keys=recordedClip(m,{id:'precise',frames,channels:['turn'],tolerance:.001}).tracks.turn;
  assert.equal(keys.length,4);
  for(const {time,pose} of frames)assert.equal(parameterTrack(p,keys,time,'linear',p.timePrecision),pose.turn);
});
