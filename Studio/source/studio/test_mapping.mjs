import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {dial,dialRule} from './example-dial.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {mappingKeys} from './mapping-control.mjs';
import {propertyKey} from './control-key.mjs';
import {mixChannel} from './channel-mapping.mjs';
import {shortest} from './skeleton-transform.mjs';

const close=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,a+' ≠ '+b);
const info=(model,t)=>{
  const a=createInstance(loadModel(model)),f=a.seek(t).modeling;
  a.dispose();return f.mappings.phase;
};
const change=(s,rule)=>s.dispatch({op:'constraint.set',value:rule});
const bone=(m,id)=>m.rig.bones.find(b=>b.id===id);

test('S03 · 推进一百单位，指针旋转半圈并按独立权重缩放，回零，掌心跟随',()=>{
  const m=dial(),a=createInstance(loadModel(m));
  let worst=0;
  for(let i=0;i<=480;i++){
    const t=i/120,{modeling:r}=a.seek(t),state=r.mappings.phase;
    const x=r.bones.lever[4]-232,rot=x*Math.PI/100,sx=1+x/400;
    close(state.input.x,x);close(state.output.angle,x*1.8);close(state.output.scaleX,sx);
    close(r.bones.dial[0],sx*Math.cos(rot));close(r.bones.dial[1],sx*Math.sin(rot));
    close(r.bones.dial[2],-Math.sin(rot));close(r.bones.dial[3],Math.cos(rot));
    if(t>=.75&&t<=3.25)worst=Math.max(worst,r.ik.touch.final.error);
    if(t===2){close(x,100);close(state.output.angle,180);close(sx,1.25);}
  }
  a.dispose();assert.ok(worst<1e-8);console.log({frames:481,worst});
});

test('S03 · 输入和输出空间分开，镜像、切变与旋转父骨不会污染世界轴',()=>{
  const m=dial(),s=documentSession(m);
  Object.assign(bone(m,'tower'),{angle:-30,scaleX:-1.5,scaleY:.6,shear:21});
  const mappings=[dialRule.mappings[0],{from:'x',to:'scaleX',input:[0,100],output:[-1,-2]}];
  change(s,{...dialRule,space:'world',inputSpace:'local',mappings});
  const actor=createInstance(loadModel(m));
  for(let i=0;i<=120;i++){
    const r=actor.seek(1+i/120).modeling,phase=r.mappings.phase,t=phase.input.x/100;
    close(r.bones.dial[0],-(1+t)*Math.cos(t*Math.PI));close(r.bones.dial[1],-(1+t)*Math.sin(t*Math.PI));
    close(phase.output.angle,t*180);
  }
  actor.dispose();
  const before=structuredClone(m);
  assert.throws(()=>change(s,{...dialRule,space:'world'}),/翻转骨轴/);
  assert.deepEqual(m,before);
  change(s,{...dialRule,space:'local',inputSpace:'world',mappings:dialRule.mappings.map(r=>({...r,input:[232,332]}))});
  const a=info(m,1.5);
  close(a.input.x,282);close(a.output.angle,90);close(a.output.scaleX,1.125);
  assert.throws(()=>change(s,{...dialRule,from:'lever',bone:'rail',inputSpace:'world'}),/被控骨骼/);
});

test('S03 · 世界位置、角、缩放和剪切反算控制骨，保留其余五个通道，成组撤回',()=>{
  const m=dial(),s=documentSession(m),t=1.5;
  Object.assign(bone(m,'rail'),{angle:41,scaleX:-1.1,scaleY:1.28,shear:-15});
  Object.assign(bone(m,'lever'),{angle:-25,scaleX:.92,scaleY:1.1,shear:6});
  change(s,{...dialRule,inputSpace:'world'});
  const baseline=info(m,t),saved=structuredClone(m.animation);
  for(const [k,v] of Object.entries({x:226,y:93,angle:129,scaleX:-.73,scaleY:.73,shear:32})){
    s.dispatch({op:'batch',commands:mappingKeys(m,baseline,k,t,v)});
    const actual=info(m,t);
    for(const name of ['x','y','angle','scaleX','scaleY','shear']){
      const target=k===name?v:baseline.input[name];
      close(name==='angle'?shortest(actual.input[name]-target):actual.input[name]-target,0);
    }
    s.dispatch({op:'undo'});assert.deepEqual(m.animation,saved);
  }
  assert.throws(()=>mappingKeys(m,baseline,'scaleX',t,1),/零点/);
  assert.throws(()=>mappingKeys(m,baseline,'shear',t,90),/剪切/);
});

test('S03 · 每个输出的权重能单独打键，拒绝越界和丢失通道，旧名称复制仍可使用',()=>{
  const m=dial(),s=documentSession(m),channel=mixChannel('scaleX');
  for(const [t,v] of [[1,1],[2,0]])s.dispatch(propertyKey(m,'constraint','phase',channel,t,v));
  const a=info(m,1.5),b=info(m,2);
  close(a.weights.scaleX,.5);close(a.output.scaleX,1.125);
  close(b.weights.scaleX,0);close(b.output.angle,180);close(b.output.scaleX,1);
  assert.throws(()=>s.dispatch(propertyKey(m,'constraint','phase',channel,1,-.25)),/约束键/);
  assert.throws(()=>change(s,{...dialRule,mappings:[dialRule.mappings[0]]}),/该属性/);
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});
  change(s,{type:'copy',id:'phase',from:'lever',bone:'dial',channels:['x'],offset:{x:4}});
  const actor=createInstance(loadModel(m));close(actor.seek(2).modeling.bones.dial[4],492);actor.dispose();
});

test('S03 · 世界角映射连续跨越正负 180 度',()=>{
  const m=dial(),s=documentSession(m);
  change(s,{...dialRule,inputSpace:'world',mappings:[{from:'angle',to:'x',input:[160,200],output:[0,100]}]});
  s.dispatch({op:'property-set',id:'leverAngle',value:{kind:'bone',target:'lever',channel:'angle',keys:[[0,160],[4,200]]}});
  const a=createInstance(loadModel(m));
  for(let i=0;i<=240;i++)close(a.seek(i/60).modeling.mappings.phase.output.x,100*i/240);
  a.dispose();
});
