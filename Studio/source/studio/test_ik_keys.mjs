import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSkeleton} from './skeleton.mjs';
import {propertyKey} from './control-key.mjs';
import {ikPoseKeys,ikRamp} from './ik-keys.mjs';
import {applyConstraintKeys} from './animated-constraints.mjs';
import {documentSession} from './model.mjs';
import {propertiesAt} from './property-sampler.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {timelineRows,canEase} from './timeline-rows.mjs';
import {targetFromRoot} from './modeling-chain.mjs';
import {dial} from './example-dial.mjs';

const atTime=(m,t)=>applyConstraintKeys(m.rig.constraints.find(c=>c.id==='touch'),propertiesAt(m,t).constraints.touch);
const area=m=>m[0]*m[3]-m[1]*m[2];
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t,a+' ≠ '+b);

test('S01 · 任意相连方向的双骨可拉伸，纵向、反向、双轴反射和斜切父骨均保持面积',()=>{
  let n=0,worst=0,error=0;
  for(const sx of [-1,1])for(const sy of [-1,1])for(const child of [-1,1]){
    for(const dir of [0,30,80,90,120,180,233,270,330]){
      const theta=dir*Math.PI/180;
      const bones=[{id:'base',x:3,y:5,scaleX:-1.4,scaleY:.85,angle:19,shear:-21,length:4},
        {id:'a',parent:'base',x:0,y:0,length:10,scaleX:sx,scaleY:sy,angle:-65},
        {id:'b',parent:'a',x:10*Math.cos(theta),y:10*Math.sin(theta),length:10,angle:0,scaleX:child}];
      const solve=makeSkeleton({bones,constraints:[{id:'touch',type:'ik',target:[0,0],bones:['a','b'],stretch:true,preserveVolume:true}]});
      for(let i=0;i<90;i++){
        const t=i*2*Math.PI/90;
        const r=solve({},null,{touch:{targetX:3+45*Math.cos(t),targetY:5+45*Math.sin(t)}});
        const ratio=area(r.world.get('a'))/area(r.world.get('base'));
        worst=Math.max(worst,r.ik.touch.final.error);
        error=Math.max(error,Math.abs(ratio-sx*sy));n++;
      }
    }
  }
  console.log({n,worst,error});assert.ok(worst<1e-7);assert.ok(error<1e-9);
});

test('S01 · 接管、握住机关、释放，6 帧切换 24/30/60 fps，完整撤销',()=>{
  for(const fps of [24,30,60]){
    const m=dial({unkeyed:true}),s=documentSession(m),orig=structuredClone(m.animation);
    s.dispatch(ikRamp(m,atTime(m,.5),.5,6,fps,1));
    s.dispatch(ikRamp(m,atTime(m,3.25),3.25,6,fps,0));
    for(let i=0;i<=6;i++){
      const u=i/6,w=u*u*(3-2*u);
      near(atTime(m,.5+i/fps).mix,w);near(atTime(m,3.25+i/fps).mix,1-w);
    }
    assert.throws(()=>ikRamp(m,atTime(m,.45),.45,12,24,1),/已有/);
    assert.throws(()=>ikRamp(m,atTime(m,3.9),3.9,12,24,1),/超出/);
    assert.throws(()=>ikRamp(m,atTime(m,.5),.5,0,24,1),/帧数/);
    const a=createInstance(loadModel(m));
    for(const t of [.5,.5+6/fps,3.25,3.25+6/fps]){
      const p=a.seek(t-1e-7).modeling.ik.touch.final.tip,q=a.seek(t+1e-7).modeling.ik.touch.final.tip;
      assert.ok(Math.hypot(p[0]-q[0],p[1]-q[1])<1e-4);
    }
    a.dispose();
    s.dispatch({op:'undo'});s.dispatch({op:'undo'});
    assert.deepEqual(m.animation,orig);
  }
});

test('S01 · 拉伸、软伸直、面积保持和反弯分时接管，独立写两轴和保存姿势',()=>{
  const m=dial(),s=documentSession(m),rest=structuredClone(m.rig.constraints);
  s.dispatch(ikPoseKeys(m,{...atTime(m,1.95),stretch:false,softness:33,bend:1},1.95));
  s.dispatch(ikPoseKeys(m,{...atTime(m,2.125),stretch:true,softness:0,bend:-1},2.125));
  s.dispatch(ikPoseKeys(m,{...atTime(m,3),target:[7,5]},3,'target'));
  assert.deepEqual(m.rig.constraints,rest);
  const flag=timelineRows(m.animation).find(r=>r.channel==='stretch');
  assert.equal(canEase(flag),false);
  assert.equal(atTime(m,2.124999).stretch,false);assert.equal(atTime(m,2.125).stretch,true);
  assert.equal(atTime(m,2.125).bend,-1);assert.equal(atTime(m,2).bend,1);
  assert.throws(()=>s.dispatch(propertyKey(m,'constraint','touch','compress',3,1)),/不支持/);
  assert.throws(()=>s.dispatch(propertyKey(m,'constraint','touch','stretch',3,.5)),/约束键/);
  assert.throws(()=>s.dispatch({...propertyKey(m,'constraint','touch','stretch',3,0),curve:'linear'}),/约束键/);
  const a=createInstance(loadModel(m));
  const soft=a.seek(2).modeling,reach=a.seek(2.125).modeling;
  assert.ok(soft.ik.touch.final.error>20);near(reach.ik.touch.final.error,0);near(area(reach.bones.arm),1);
  a.dispose();
  const before=structuredClone(m);
  s.dispatch({op:'motion-clip',id:'other',tracks:{},duration:.1});
  s.dispatch({op:'property-set',clip:'other',id:'mix',value:{target:'touch',channel:'mix',kind:'constraint',keys:[[0,1]]}});
  s.dispatch({op:'motion-layer',id:'other',clip:'other',start:.1,end:.2});
  assert.throws(()=>ikRamp(m,atTime(m,0),0,6,24,1),/片段/);
  assert.deepEqual(m.animation.propertyTracks,before.animation.propertyTracks);
});

test('S01 · 后续约束移动目标时，拖动坐标仍按 IK 实际求解空间反算',()=>{
  const m=dial();
  m.rig.constraints.push({type:'copy',id:'post',from:'tower',bone:'lever',channels:['x','y'],offset:{x:5}});
  const a=createInstance(loadModel(m)),r=a.seek(1.5),ik=r.modeling.ik.touch;
  assert.deepEqual(ik.atSolve.target,[282,160]);assert.notDeepEqual(ik.final.target,ik.atSolve.target);
  assert.deepEqual(targetFromRoot(m.rig,atTime(m,1.5),[287,167],r),[5,7]);
  a.dispose();
});
