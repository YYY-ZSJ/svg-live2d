import assert from 'node:assert/strict';
import test from 'node:test';
import {at} from './geometry.mjs';
import {blankProject} from './project-settings.mjs';
import {step,heel} from './example-step.mjs';
import {documentSession} from './model.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {pinInterval,traceContact} from './contact-trace.mjs';
import {inheritanceModes} from './skeleton-transform.mjs';
import {captureTimeline} from './capture-timeline.mjs';

const near=(x,y=0,tol=1e-9)=>assert.ok(Math.abs(x-y)<=tol,x+' ≠ '+y);
const simple=()=>step({audio:false});

test('A05 · 一次试摆和提交，固定脚底，首尾仍为原动画，重开/撤销/重做',()=>{
  const m=simple(),s=documentSession(m),before=traceContact(m,heel),orig=structuredClone(m);
  near(before.peak.time,.625);near(before.peak.error,Math.hypot(16,6));
  near(before.length,2*before.peak.error);assert.deepEqual(before.target,[162,252]);
  const cmd=pinInterval(m,heel,before.target),preview=s.preview(cmd).model;
  assert.deepEqual(m,orig);
  for(const fps of [23.976,24,30,60,120,240]){
    const final=traceContact(preview,{...heel,fps,target:before.target});
    near(final.rms);near(final.peak.error);near(final.length);
    assert.equal(final.frames[0].time,heel.from);assert.equal(final.frames.at(-1).time,heel.to);
  }
  s.dispatch(cmd);
  assert.deepEqual(m.animation.propertyTracks.slice(0,-1),orig.animation.propertyTracks);
  assert.deepEqual(m.source,orig.source);
  const actor=createInstance(loadModel(JSON.parse(JSON.stringify(m))));
  for(const [time,expected] of [[.3125,.5],[.9375,.5],[.625,1],[.375,1],[.875,1],[.25,0],[1,0]]){
    const r=actor.seek(time).modeling,pin=r.contacts['pin-1'];
    near(pin.weight,expected);assert.deepEqual(at(r.bones.front,heel.point),pin.point);
    if(expected===1)near(pin.error);
    if(!expected)assert.deepEqual(pin.point,pin.before);
  }
  actor.dispose();
  s.dispatch({op:'undo'});assert.deepEqual(m.animation,orig.animation);assert.deepEqual(m.rig,orig.rig);
  assert.deepEqual(traceContact(m,heel),before);
  s.dispatch({op:'redo'});assert.deepEqual(m.rig,preview.rig);assert.deepEqual(m.animation,preview.animation);
});

function platform(inherit){
  const m=blankProject('扶梯',500,300);
  m.rig.bones=[
    {id:'origin',angle:43,x:126,y:43,scaleX:-1.2,scaleY:.83,shear:-16,length:50},
    {id:'body',parent:'origin',angle:-72,x:30,y:60,length:47,inherit},
    {id:'front',parent:'body',angle:13,x:12,y:29,length:73},
    {id:'lift',angle:-21,x:72,y:134,scaleX:.7,shear:7,length:105}
  ];
  m.animation.duration=2;
  m.animation.propertyTracks=[
    ['origin','angle',43,-12],['body','x',30,62],['front','angle',13,51],['lift','y',134,207],['lift','angle',-21,16]
  ].map(([target,channel,a,b])=>({kind:'bone',id:target+channel,target,channel,keys:[[0,a],[1,b],[2,a]]}));
  return m;
}
test('A05 · 五类继承、镜像剪切父骨、旋转平台、沿世界轴分别约束，点随目标一起运动',()=>{
  for(const inherit of inheritanceModes)for(const axis of ['x','y','xy']){
    const m=platform(inherit),s=documentSession(m),opts={...heel,reference:'lift',move:'body',axis,fps:120,fadeFrames:0};
    const before=traceContact(m,opts);
    assert.ok(before.peak.error>1);
    s.dispatch(pinInterval(m,opts,before.target));
    const result=traceContact(m,{...opts,target:before.target});near(result.peak.error);
    for(const [i,f] of result.frames.entries()){
      for(const [j,name] of ['x','y'].entries())near(f.point[j],axis.includes(name)?f.anchor[j]:before.frames[i].point[j]);
    }
    const a=createInstance(loadModel(m));
    for(const [t,weight] of [[.375-1e-6,0],[.375,1],[.875,1],[.875+1e-6,0]]){
      const r=a.seek(t).modeling;near(r.contacts['pin-1'].weight,weight);
    }
    a.dispose();
  }
});
test('A05 · 接触报告使用最终位置，检测相互冲突的固定和烘焙覆盖，允许目标打键',()=>{
  const m=simple(),s=documentSession(m),target=traceContact(m,heel).target;
  s.dispatch(pinInterval(m,heel,target));
  s.dispatch(pinInterval(m,heel,[target[0]+5,target[1]]));
  const trace=traceContact(m,heel);near(trace.held.get('pin-1'),5);near(trace.held.get('pin-2'),0);
  s.dispatch({op:'undo'});
  s.dispatch({op:'property-set',id:'slide',value:{kind:'constraint',target:'pin-1',channel:'targetX',
    keys:[[.375,162],[.875,182]]}});
  const capture=captureTimeline(m,{...heel,bones:['front']});
  near(at(capture[6].bones.front,heel.point)[0],172);
  const fixed=[1,0,0,1,180,186];
  s.dispatch({op:'property-set',id:'late',value:{kind:'final',target:'front',channel:'world',keys:[[0,fixed]]}});
  const a=createInstance(loadModel(m)),report=a.seek(.625).modeling.contacts['pin-1'];
  near(report.error,Math.hypot(8,-2));assert.deepEqual(report.point,[180,250]);a.dispose();
});
test('A05 · 非祖先、循环参照、失效帧率和坏点都不能改动原工程',()=>{
  const m=simple(),s=documentSession(m),before=structuredClone(m),target=[162,252];
  for(const options of [{move:'rear'},{reference:'torso'},{reference:'absent'},{point:[1,NaN]},{axis:'z'},{fadeFrames:-1}])
    assert.throws(()=>pinInterval(m,{...heel,...options},target));
  assert.throws(()=>traceContact(m,{...heel,fps:241}));
  const c=pinInterval(m,heel,target).commands[0];c.value.targetBone='front';
  assert.throws(()=>s.dispatch(c),/参考骨/);assert.deepEqual(m,before);
});
test('A04 · 两键腕部曲线过冲后回落，双眼限幅，脚跟位置与 SDK、采样器一致',()=>{
  const m=step({fixed:true,audio:false}),a=createInstance(loadModel(m));
  assert.equal(m.animation.propertyTracks.find(r=>r.id==='wrist-angle').keys.length,2);
  const poses=captureTimeline(m,{bones:['wrist','front'],fps:120});
  let high=-Infinity;
  for(const {time,pose,bones} of poses){
    const r=a.seek(time),angle=r.modeling.properties.bones?.wrist?.angle;
    assert.ok(pose.blink>=0&&pose.blink<=1);near(pose.blink,r.pose.blink);
    if(time>=.5)high=Math.max(high,angle);
    if(time===1){near(angle,16);near(pose.blink,1);}
    if(time>=heel.from&&time<=heel.to)near(r.modeling.contacts['pin-1'].error);
    for(const id of ['wrist','front'])assert.deepEqual(r.modeling.bones[id],bones[id]);
  }
  assert.ok(high>23&&high<24);a.dispose();
});
