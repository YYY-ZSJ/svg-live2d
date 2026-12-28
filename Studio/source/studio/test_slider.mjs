import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {sampleAuthoredMotion,sampleMotion,poseEvaluator} from './motion-runtime.mjs';
import {bindSliders} from './animation-slider.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {controlKey} from './control-key.mjs';
import {grip} from './example-grip.mjs';
import {captureTimeline,evaluateFrames} from './capture-timeline.mjs';

const wrist={id:'wrist',clip:'hold',bone:'upper',channel:'angle',range:[0,40]};
function sample(){
  const m=modelingFixture();
  m.animation.tracks={turn:[[0,0,'linear'],[1,40,'linear'],[2,0]]};
  const s=documentSession(m);
  s.dispatch({op:'motion-clip',id:'hold',duration:2,tracks:{smile:[[0,0],[2,1]]},
    events:[{id:'click',time:1,name:'click'}]});
  s.dispatch({op:'property-set',clip:'hold',id:'grip',value:{kind:'slot',target:'wardrobe',channel:'attachment',keys:[[0,'navy'],[1,'ochre']]}});
  s.dispatch({op:'motion-clip',id:'flex',duration:1,tracks:{bend:[[0,0],[1,35]]}});
  return {s,m};
}

test('S04 · 按需查询指定滑块的原生选时，乱序复查与播放器相同，默认帧不带额外字段',()=>{
  const {m,s}=sample();
  s.dispatch({op:'slider.set',value:{id:'follow',clip:'flex',parameter:'smile',window:[1,0],range:[0,1],mix:.7}});
  s.dispatch({op:'slider.set',value:wrist});
  const actor=createInstance(loadModel(m));
  const times=[1.4,0,.2,1,2].map(time=>({time}));
  for(const frame of evaluateFrames(m,times,{sliders:['follow'],bones:['upper']})){
    assert.deepEqual(Object.keys(frame.sliders),['follow']);
    assert.deepEqual(frame.sliders.follow,actor.seek(frame.time).modeling.sliders.follow);
    assert.ok(frame.skeleton.world.has('upper'));
  }
  actor.dispose();
  for(const opts of [{},{sliders:[]}])for(const frame of evaluateFrames(m,times,opts))
    assert.equal('sliders' in frame,false);
  assert.throws(()=>[...evaluateFrames(m,times,{sliders:['missing']})],/滑块不存在 missing/);
});

test('S04 · 角度选时同步参数与插槽，逆序声明的滑块按输入关系采样，逐帧录制不触发事件',()=>{
  const {m,s}=sample();
  s.dispatch({op:'slider.set',value:{id:'follow',clip:'flex',parameter:'smile',range:[0,1]}});
  s.dispatch({op:'slider.set',value:wrist});
  const model=loadModel(m),log=[],a=createInstance(model,{onEvent:e=>log.push(e)});
  const report=a.update(.5);
  assert.equal(report.pose.smile,.5);
  assert.equal(report.pose.bend,17.5);
  assert.equal(report.modeling.slots.wardrobe,'ochre');
  assert.deepEqual(report.modeling.sliders.wrist,{clip:'hold',value:20,fraction:.5,local:1,weight:1});
  assert.equal(sampleMotion(model,.5).bend,17.5);
  const frames=captureTimeline(m,{bones:['upper','lower']});
  for(const frame of frames)assert.deepEqual(a.seek(frame.time).pose,frame.pose);
  assert.deepEqual(log,[]);
  const context={clipPreview:'hold',live:[{clip:'hold',local:.25,weight:1,mode:'override'}]};
  const pose=poseEvaluator(m)(sampleAuthoredMotion(m,0,context.live),context);
  assert.ok(pose.smile>0&&pose.smile<.1);
  assert.equal(bindSliders(m)(pose,context).live.filter(p=>p.clip==='hold').length,1);
  a.dispose();
});

test('S04 · 手动输入、反向范围、限幅、淡混和撤销，不写回源片段',()=>{
  const {s,m}=sample(),original=structuredClone(m.animation.clips);
  const control={id:'handle',clip:'hold',value:0,range:[1,0],mix:.6};
  s.dispatch({op:'slider.set',value:control});
  const actor=createInstance(loadModel(m));
  assert.equal(actor.update(0).pose.smile,.6);
  assert.equal(actor.observe().modeling.slots.wardrobe,'ochre');
  s.dispatch({op:'slider.set',value:{...control,value:3}});
  assert.equal(sampleMotion(m,0).smile,0);
  s.dispatch({op:'undo'});assert.equal(sampleMotion(m,0).smile,.6);
  assert.throws(()=>s.dispatch({op:'slider.set',value:{...control,mix:1.01}}),/混合/);
  assert.deepEqual(m.animation.clips,original);
  actor.dispose();
});

test('S04 · 拒绝经控制骨和参数驱动间接反馈，失败不改变工程',()=>{
  const {m,s}=sample();
  s.dispatch({op:'slider.set',value:{...wrist,bone:'lower'}});
  const before=structuredClone(m);
  assert.throws(()=>s.dispatch({op:'slider.set',value:{id:'loop',clip:'flex',parameter:'smile',range:[0,1]}}),/循环.*(loop|wrist)/);
  assert.deepEqual(m,before);
  s.dispatch({op:'undo'});
  m.rig.parameterDrivers=[{source:'smile',target:'wardrobe',keys:[[0,0],[1,1]]}];
  const next=documentSession(m);
  assert.throws(()=>next.dispatch({op:'slider.set',value:{id:'back',clip:'hold',parameter:'wardrobe',range:[0,1]}}),/循环.*back/);
});

test('S04 · 带初始姿态、参数驱动和统一缩放时按目标局部值打键，不丢原有切线',()=>{
  const m=grip(),s=documentSession(m),target='wrist',t=.8;
  const b=m.rig.bones.find(b=>b.id===target);
  for(const [k,gain] of Object.entries({x:3,y:-8,shear:15,scaleX:.2,scaleY:-.3}))b.drivers[k]=[{parameter:'bias',gain}];
  b.shear=-9;b.scaleX=1.2;b.scaleY=.8;
  s.dispatch({op:'property-set',id:'size',value:{kind:'bone',target,channel:'scale',keys:[[0,1.15]]}});
  for(const [channel,value] of Object.entries({x:52,y:7,angle:28,shear:25,scaleX:2,scaleY:.56})){
    const slider={...m.rig.sliders[0],channel};
    s.dispatch({op:'slider.set',value:slider});
    s.dispatch(controlKey(m,slider,t,value));
    const actor=createInstance(loadModel(m));
    const actual=actor.seek(t).modeling.sliders['charge-up'].value;
    assert.ok(Math.abs(actual-value)<1e-8,channel+' '+actual);actor.dispose();
  }
  assert.deepEqual(m.animation.propertyTracks.find(p=>p.id==='wrist').keys[1],[t,24,'smooth']);
});

test('S04 · 同一蓄力片段复用两段手腕动作，达到阈值才换刃，滑块事件不进入队列',()=>{
  for(const [id,peak] of [['draw',1.2],['lunge',.32]]){
    const m=grip(),log=[],a=createInstance(loadModel(m),{onEvent:e=>log.push(e)});
    a.play(0,id);assert.equal(a.update(peak/6).modeling.slots.weapon,'gold');
    const report=a.update(5*peak/6);
    assert.equal(report.modeling.slots.weapon,'ice');assert.equal(report.pose.charge,1);
    assert.equal(report.modeling.sliders['charge-up'].local,1);
    a.update(1.65);assert.equal(log.filter(e=>e.type==='event').length,0);a.dispose();
  }
});

test('S04 · 烘焙层可接管滑块输出；主轴打键时不覆盖正在播放的同通道片段',()=>{
  const {s,m}=sample();
  s.dispatch({op:'slider.set',value:wrist});
  s.dispatch({op:'motion-clip',id:'take',baked:true,duration:2,tracks:{smile:[[0,.35]]}});
  s.dispatch({op:'motion-layer',id:'bake',clip:'take'});
  assert.equal(sampleMotion(m,.5).smile,.35);
  const model=grip();
  documentSession(model).dispatch({op:'motion-layer',id:'action',clip:'draw'});
  assert.throws(()=>controlKey(model,model.rig.sliders[0],.8,18),/片段 draw/);
});

test('S04 · 反采片段的一段，越过两端循环，加法保留基础值，同一骨其他通道能独立修正',()=>{
  const {m,s}=sample();
  s.dispatch({op:'motion-key',name:'smile',time:0,value:.2});
  s.dispatch({op:'property-set',id:'x',clip:'hold',value:{kind:'bone',target:'upper',channel:'x',keys:[[0,25],[2,33]]}});
  const control={...wrist,window:[1.5,.5],range:[10,30],loop:true,mode:'add',mix:.5};
  s.dispatch({op:'slider.set',value:control});
  const actor=createInstance(loadModel(m));
  for(const [t,local] of [[0,1],[.25,1.5],[.5,1],[.75,.5],[1,1]]){
    const r=actor.seek(t),u=local/2;
    assert.equal(r.modeling.sliders.wrist.local,local);
    assert.equal(r.modeling.properties.bones.upper.x,25+2*local);
    assert.ok(Math.abs(r.pose.smile-(.2+.5*u*u*(3-2*u)))<1e-7);
  }
  actor.dispose();
  for(const bad of [{window:[-1,0]},{window:[0,2.1]},{window:[]},{mode:'silent'},{loop:1}])
    assert.throws(()=>s.dispatch({op:'slider.set',value:{...control,...bad}}),/滑块/);
  s.dispatch({op:'slider.set',value:{...control,channel:'scaleY'}});
  assert.throws(()=>s.dispatch({op:'property-set',id:'feedback',clip:'hold',value:{
    kind:'bone',target:'upper',channel:'scale',keys:[[0,1]]}}),/循环/);
});
