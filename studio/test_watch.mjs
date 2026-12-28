import test from 'node:test';
import assert from 'node:assert/strict';
import {watchScout} from './example-watch.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';

const slash={mask:['arm','torso','helmet','trail','guard'],mix:.055};
const feed={timeout:.18,smoothing:.035,release:.08};

test('R02/R03/R06 · 同一角色连续呼吸和注视三十秒，叠加口形、头转、笑和攻击中断',()=>{
  const model=loadModel(watchScout()),log=[];
  const a=createInstance(model,{onEvent:e=>log.push(e)}),b=createInstance(model);
  const rate=60,values=new Map(),seconds=32;
  a.record(true);
  for(let frame=0;frame<seconds*rate;frame++){
    const t=frame/rate;
    if(t<30){
      a.input('pointer',{gazeX:Math.sin(t*2),gazeY:Math.cos(t*3)},feed);
      a.input('voice',{open:.5+.5*Math.sin(t*14),yaw:Math.sin(t*4)},feed);
    }
    const cycle=frame%(3*rate);
    if(t<30){
      if(cycle===0){a.play(1,'slash',slash);a.play(2,'smile');}
      if(cycle===12)a.play(1,'hurt',slash);
      if(cycle===60)a.play(1,'slash',slash);
      if(cycle===81)a.play(1,'hurt',slash);
      if(cycle===90)a.wear(['frost','crimson']);
      if(cycle===115)a.wear([]);
      if(cycle===147)a.wear(['steel']);
    }
    const {pose,modeling:state}=a.update(1/rate),base=b.update(1/rate);
    assert.ok(Math.abs(a.elapsed-(frame+1)/rate)<1e-9);
    assert.equal(pose.breath,base.pose.breath);
    assert.deepEqual(state.bones.front,base.modeling.bones.front);
    assert.deepEqual(state.bones.rear,base.modeling.bones.rear);
    if(t<30&&cycle===16)assert.equal(state.slots.mood,'laugh');
    if(t<30&&cycle===115){assert.equal(state.slots.weapon,'empty');assert.equal(a.attachment('blade'),null);}
    if(t<30&&cycle===95){assert.equal(state.slots.weapon,'ice');assert.ok(a.attachment('blade'));}
    for(const id of ['breath','yaw','gazeX','gazeY','open','joy']){
      const [low,high]=values.get(id)??[Infinity,-Infinity];
      values.set(id,[Math.min(low,pose[id]),Math.max(high,pose[id])]);
    }
  }
  for(const [id,[low,high]] of values)assert.ok(high-low>.82,id);
  const hits=log.filter(e=>e.name==='hit');
  assert.equal(hits.length,10);
  assert.ok(hits.every(e=>e.payload.point==='blade'));
  assert.equal(log.filter(e=>e.type==='interrupt'&&e.clip==='slash').length,20);
  const frames=a.record(false);assert.equal(frames.length,seconds*rate);
  assert.deepEqual(a.observe().pose,b.observe().pose);
  assert.deepEqual(a.observe().modeling.bones,b.observe().modeling.bones);
  assert.equal(a.attachment('blade').angle,b.attachment('blade').angle);
  a.dispose();b.dispose();
});

test('R06 · 剑尖的依赖由钢刃和冰刃共享，卸装中断后不再命中',()=>{
  const model=loadModel(watchScout()),events=[];
  const a=createInstance(model,{onEvent:e=>events.push(e)});
  a.play(1,'slash',slash);a.update(.3);
  const blade=a.attachment('blade');
  assert.ok(blade?.active);
  a.wear(['crimson','frost']);assert.deepEqual(a.attachment('blade'),blade);
  a.clear(1);a.wear(['crimson']);a.update(.5);assert.equal(a.attachment('blade'),null);
  assert.equal(events.filter(e=>e.name==='hit').length,0);
  a.wear(['crimson','steel']);assert.ok(a.attachment('blade')?.active);
  const area=a.attachment('helmet').points;
  const center=[0,1].map(i=>area.reduce((sum,p)=>sum+p[i],0)/area.length);
  assert.deepEqual(a.hitTest(center,{screen:false}),['helmet']);
  assert.equal(a.observe().pose.breath,sampleAuthoredMotion(model,a.time).breath);
  a.dispose();
});
