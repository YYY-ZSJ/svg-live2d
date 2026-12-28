import test from 'node:test';
import assert from 'node:assert/strict';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession} from './model.mjs';
import {pack} from './storage.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {buildKeyform} from './keyforms.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {propertiesAt} from './property-tracks.mjs';

function fixture(){
  const m=modelingFixture(),s=documentSession(m);
  s.dispatch({op:'motion-clip',id:'slash',duration:1,events:[{id:'hit',time:.5,name:'hit'}],tracks:{turn:[[0,30]],bend:[[0,50]]}});
  s.dispatch({op:'property-set',clip:'slash',id:'wrist',value:{kind:'bone',target:'upper',channel:'angle',keys:[[0,12],[1,24]]}});
  s.dispatch({op:'motion-clip',id:'stun',duration:.4,tracks:{turn:[[0,-10]]}});
  return m;
}
test('R01 · 未启用的物理和染色字段与存档一致，直接跳帧不会补出空键',()=>{
  const actor=createInstance(loadModel(fixture()));
  try{
    for(const t of [1.5,.25,0]){
      const frame=actor.seek(t);
      assert.equal(Object.hasOwn(frame,'physics'),false);
      for(const key of ['bonePhysics','slotTints'])assert.equal(Object.hasOwn(frame.modeling,key),false,key);
    }
  }finally{actor.dispose();}
});

test('R01 · 编辑器保留历史，播放器剔除历史与编辑面板',()=>{
  const m=fixture(),player=pack(m,'player'),editor=pack(m,'editor');
  assert.ok(editor.includes('studio/modeling-panel.mjs'));
  assert.ok(!player.includes('studio/modeling-panel.mjs'));
  const extract=s=>JSON.parse(s.match(/id="project">(.+?)<\/script>/s)[1]);
  assert.equal(extract(player).history?.entries.length??0,0);
  assert.equal(extract(editor).history.entries.length,3);
  assert.ok(player.length<editor.length);
});
test('R01/R02 · 一份只读模型，十实例与多路输入，连续 30 秒不打断时钟',()=>{
  const m=fixture(),model=loadModel(m),instances=Array.from({length:10},()=>createInstance(model));
  assert.ok(Object.isFrozen(model.rig.bones[0]));assert.ok(!model.history);
  const first=instances[0];first.record(true);
  for(let i=0;i<900;i++){
    first.input('mouse',{turn:12},{offset:2,gain:2,timeout:.15,smoothing:.02});
    first.input('voice',{smile:.4},{priority:1,timeout:.15});
    first.update(1/30);
  }
  assert.ok(Math.abs(first.elapsed-30)<1e-9);
  assert.equal(first.observe().pose.turn,26);assert.equal(first.observe().pose.smile,.4);
  assert.equal(first.record(false).length,900);
  assert.equal(instances[1].elapsed,0);assert.equal(instances[1].observe().pose.smile,0);
  first.update(2);instances[1].update(32);
  assert.ok(Math.abs(first.observe().pose.turn-instances[1].observe().pose.turn)<1e-6);
  instances.forEach(a=>a.dispose());assert.throws(()=>first.update(0));
});
test('R03 · 命中前、后打断，分层遮罩、队列跨帧与清空',()=>{
  const m=loadModel(fixture());
  for(const dt of [.49,.5,.51]){
    const events=[],a=createInstance(m,{onEvent:e=>events.push(e)}),b=createInstance(m);
    a.play(1,'slash',{mask:['turn','upper']});a.update(dt);b.update(dt);
    assert.equal(a.observe().pose.turn,30);assert.equal(a.observe().pose.bend,b.observe().pose.bend);
    assert.ok(a.observe().modeling.properties.bones.upper.angle>12);
    a.play(1,'stun',{mix:.1});a.update(.7);
    assert.equal(events.filter(e=>e.name==='hit').length,dt<.5?0:1);
    assert.equal(events.filter(e=>e.type==='interrupt').length,1);
    assert.deepEqual(a.observe().modeling.properties,structuredClone(propertiesAt(m,dt+.7)));
    a.play(2,'stun');a.queue(2,'slash');a.update(.95);
    assert.equal(events.filter(e=>e.name==='hit').length,dt<.5?1:2);
    a.clear(2);a.update(.01);assert.equal(a.observe().modeling.properties.bones.upper,undefined);
  }
});

test('R02 · 离线试摆不推进事件或时钟，继续时队列按原进度推进',()=>{
  const model=loadModel(fixture()),events=[];
  const actor=createInstance(model,{onEvent:e=>events.push(e)});
  actor.play(1,'slash');actor.update(.31);
  const first=actor.observe(),count=events.length;
  const view=actor.previewPose({turn:5,smile:.3});
  assert.equal(view.pose.turn,5);
  assert.equal(actor.observe().pose.smile,.3);
  assert.equal(actor.elapsed,.31);assert.equal(actor.time,.31);
  assert.equal(events.length,count);
  assert.throws(()=>actor.previewPose({}, {time:-1}),/超出主轴/);
  assert.throws(()=>actor.previewPose({turn:1e4}),/超出范围/);
  actor.update(0);
  assert.deepEqual(actor.observe(),first);
  actor.update(.2);assert.equal(events.filter(e=>e.name==='hit').length,1);
  actor.record(true);assert.throws(()=>actor.previewPose({}),/录制/);
  assert.equal(actor.record(false).length,0);
  actor.dispose();assert.throws(()=>actor.previewPose({}),/释放/);
});

test('R05 · 共用主轨采样表时保留重复角、阶跃、浮点键和各自时钟',()=>{
  const m=modelingFixture();
  m.rig.parameters.turn={min:-180,max:180,repeat:true,timePrecision:'float32'};
  m.animation.tracks.turn=[[0,172,'linear'],[.7,-175,'step'],[1.1,-130,'inverseStep'],[1.9,70,[.3,.1,.9,.5]],[3,0]];
  // Same times alone must not merge different parameter precisions or easing.
  for(const [id,precision,curve] of [['repeatPair','float32','linear'],['differentClock',undefined,'linear'],['differentEase','float32','step']]){
    m.rig.parameters[id]={min:-180,max:180,timePrecision:precision};
    m.animation.tracks[id]=structuredClone(m.animation.tracks.turn);
    m.animation.tracks[id][0][2]=curve;
  }
  const model=loadModel(m),a=createInstance(model),b=createInstance(model);
  const saved=a.seek(.35).pose;
  const snapshot=structuredClone(saved);
  m.animation.tracks.turn[0][1]=0;
  assert.equal(model.animation.tracks.turn[0][1],172);
  assert.ok(Object.isFrozen(model.animation.tracks.turn[3][2]));
  for(const t of [0,.35,.7,Math.fround(.7),1.1,Math.fround(1.1),1.101,1.9,3,2.8,.2]){
    assert.deepEqual(a.seek(t).pose,sampleAuthoredMotion(model,t));
    const p=b.update(.37).pose;
    assert.deepEqual(p,sampleAuthoredMotion(model,b.time));
  }
  assert.deepEqual(saved,snapshot);
  a.dispose();b.dispose();
});

test('R05 · 中性网格关键形保留作者偏移长度和混合结果',()=>{
  const sample=buildKeyform({axes:[{parameter:'x',keys:[0,1]}],keys:[
    {at:[0],value:{offsets:[[0,0],[0,0]]}},{at:[1],value:{offsets:[[2,-1],[0,0]]}}]});
  assert.deepEqual(sample({x:0}).offsets,[[0,0],[0,0]]);
  const points=[[1,2],[3,4]];
  sample({x:0},points);
  assert.deepEqual(points,[[1,2],[3,4]]);
  sample({x:.25},points);
  assert.deepEqual(points,[[1.5,1.75],[3,4]]);
});
