import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {poseEvaluator,sampleAuthoredMotion} from './motion-runtime.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {cape} from './example-cape.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {at} from './geometry.mjs';

const near=(x,y,e=1e-8)=>assert.ok(Math.abs(x-y)<e,x+' ≠ '+y);
const timeline=m=>{
  const solve=animatedSkeleton(m),evaluate=poseEvaluator(m);
  return t=>{
    const context={animation:true,time:t};
    return solve(evaluate(sampleAuthoredMotion(m,t),context),propertiesAt(m,t),context);
  };
};
function wing(space='world'){
  const m=modelingFixture();m.animation={duration:3,loop:false,tracks:{}};
  m.rig.bones[0].angle=90;
  m.rig.constraints=[{id:'air',type:'physics',bone:'lower',space,frequency:2,damping:.8,
    inertia:.7,forceX:600,forceY:400,xMix:.4,yMix:.5,scaleXMix:.3,scaleYMix:.2,angleMix:1,shearMix:.6}];
  documentSession(m);return m;
}

test('S06 · 世界与骨空间外力、全通道、属性键及瞬移复位',()=>{
  const m=wing('bone'),s=documentSession(m);
  s.dispatch({op:'property-set',id:'wind',value:{kind:'constraint',target:'air',channel:'wind',keys:[[0,0],[2,300]]}});
  s.dispatch({op:'property-set',id:'reset',value:{kind:'constraint',target:'air',channel:'reset',keys:[[0,0,'step'],[2,1,'step']]}});
  const clock=timeline(m),f=clock(1),p=f.local.get('lower');
  near(f.physics.air.force[0],-400+150);near(f.physics.air.force[1],600);
  const world=timeline(wing())(1);
  near(world.physics.air.force[0],600);near(world.physics.air.force[1],400);
  for(const [name,n] of Object.entries({x:49,y:0,angle:0,scaleX:1,scaleY:1,shear:0}))assert.ok(Math.abs(p[name]-n)>.0001,name);
  assert.deepEqual(clock(2).physics.air.offset,[0,0]);
  s.dispatch({op:'property-set',id:'fade',value:{kind:'constraint',target:'air',channel:'mix',keys:[[0,1],[1,0]]}});
  near(timeline(m)(1).local.get('lower').angle,0);
  for(const patch of [{frequency:0},{mass:-2},{tip:[0,0]},{space:'bad'},{shearMix:3}]){
    assert.throws(()=>s.dispatch({op:'constraint.set',value:{...m.rig.constraints[0],...patch}}));
  }
});

test('S06 · 披风急停、回落、瞬移和随机跳转与逐帧一致',()=>{
  const m=cape(),atTime=timeline(m),poses=new Map();
  const length=r=>Math.hypot(...r.physics['drag-cloth3'].offset);
  for(let i=0;i<=300;i++){
    const result=atTime(i/30);
    poses.set(i,result);
    for(const entry of Object.values(result.physics))assert.ok(Math.hypot(...entry.offset)<=12.00001);
  }
  const stop=length(poses.get(50)),rest=length(poses.get(89));
  console.log({stop,rest,tip:at(poses.get(50).world.get('cloth3'),[-32,0])});
  assert.ok(stop>rest*2);assert.deepEqual(atTime(8.01).physics['drag-cloth3'].offset,[0,0]);
  for(const frame of [43,131,3,288,171,300,0,107]){
    const result=atTime(frame/30);assert.deepEqual(result.world,poses.get(frame).world);
  }
});

test('S06 · 实时独立状态、暂停、长恢复、换装和反复重置',()=>{
  const model=loadModel(cape()),a=createInstance(model),b=createInstance(model);
  try{
    for(let i=0;i<55;i++)a.update(1/30);
    const before=a.observe();
    assert.deepEqual(a.update(0).modeling.bones,before.modeling.bones);
    assert.notDeepEqual(a.observe().modeling.bones,b.observe().modeling.bones);
    assert.deepEqual(a.update(3).modeling.bonePhysics['drag-cloth2'].offset,[0,0]);
    assert.deepEqual(a.wear([]).modeling.bonePhysics,{});
    a.wear(['crimson']);a.update(.1);
    assert.deepEqual(a.resetPhysics().modeling.bonePhysics['drag-cloth1'].offset,[0,0]);
  }finally{a.dispose();b.dispose();}
});

test('S06 · 离散外力、速度保留和局部采样对照',()=>{
  for(const rate of [30,60,120]){
    const m=wing();
    const c={id:'air',type:'physics',solver:'steps',rate,bone:'lower',stiffness:0,retention:.49,
      wind:228,gravity:-456,mass:2,angleMix:0,xMix:1,yMix:1};
    m.rig.bones[0].angle=0;m.rig.constraints=[c];documentSession(m);
    const run=timeline(m);
    let x=0,v=0;
    for(let i=0;i<=rate;i++){
      if(i){v+=114/rate;x+=v/rate;v*=.49**(60/rate);}
      for(const f of [0,.123,.999]){
        const a=run((i+f)/rate),p=a.local.get('lower');
        near(p.x,49+x);near(p.y,-2*x);near(a.physics.air.speed[0],v);
      }
    }
    near(run(0).local.get('lower').x,49);
    near(run(1).local.get('lower').x,49+x);
  }
});

test('S06 · 刚度和保留率键、静止到复位、异常限制',()=>{
  const m=wing(),c=m.rig.constraints[0];
  Object.assign(c,{solver:'steps',rate:60,retention:.9,stiffness:100,speedLimit:10});
  const s=documentSession(m);
  for(const [channel,keys] of Object.entries({stiffness:[[0,0],[1,800]],retention:[[0,1],[1,.1]],reset:[[1.2,1,'step'],[1.7,2,'step']]})){
    s.dispatch({op:'property-set',id:channel,value:{kind:'constraint',target:'air',channel,keys}});
  }
  const clock=timeline(m);
  assert.ok(Math.hypot(...clock(1.1).physics.air.offset)>.1);
  for(const t of [1.2,1.7])assert.deepEqual(clock(t).physics.air.offset,[0,0]);
  const frames=[1.522,2.75,.2,0,3,1,1.7,.35],forward=frames.map(t=>clock(t).world);
  for(const [i,t] of frames.entries())assert.deepEqual(clock(t).world,forward[i]);
  for(const patch of [{stiffness:-1},{retention:1.1},{speedLimit:-1},{rate:0},{rate:241},{solver:'other'},{solver:'spring'}]){
    assert.throws(()=>s.dispatch({op:'constraint.set',value:{...c,...patch}}));
  }
});
