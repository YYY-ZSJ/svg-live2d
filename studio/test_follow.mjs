import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSkeleton,restBoneFrames} from './skeleton.mjs';
import {at} from './geometry.mjs';
import {documentSession} from './model.mjs';
import {dial} from './example-dial.mjs';
import {propertyKey} from './control-key.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';

const close=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<t,a+' ≠ '+b);
const same=(a,b)=>a.forEach((n,i)=>close(n,b[i]));
const all={x:1,y:1,angle:1,scaleX:1,scaleY:1,shear:1};
const rule={id:'aim',type:'copy',from:'handle',bones:['child','base'],space:'world',mixes:all};
const bones=[
  {id:'parent',x:87,y:35,angle:-10,scaleX:-1.3,scaleY:.8,shear:22},
  {id:'base',parent:'parent',x:20,y:51,angle:14,scaleX:.8,scaleY:.9,shear:-15},
  {id:'child',parent:'base',x:90,y:12,angle:9,scaleX:1.2,scaleY:1.3,shear:11},
  {id:'handle',parent:'parent',x:72,y:15,angle:72,scaleX:.65,scaleY:1.1,shear:13}
].map(b=>({...b,length:42}));
const solve=(c,keys)=>makeSkeleton({bones,constraints:[c]})({},null,keys);
const rest=restBoneFrames(bones).world;

test('分轴跟随 · 同组内父子按原世界姿态统一取样，控制偏移跟着镜像轴转动',()=>{
  const r=solve(rule),m=rest.get('handle');
  same(r.world.get('base'),m);same(r.world.get('child'),m);
  const offset={x:42,y:8,angle:30};
  const shifted=solve({...rule,offset}).world.get('child');
  same(shifted.slice(4),at(m,[42,8]));
  close((shifted[0]*m[1]-shifted[1]*m[0])/(m[0]**2+m[1]**2),.5);
  for(const order of [['base','child'],['child','base']]){
    const x=solve({...rule,bones:order,mixes:{x:.5,y:-1},mix:.4});
    for(const id of order){
      const a=rest.get(id),out=x.world.get(id);
      same(out.slice(0,4),a);close(out[4],a[4]+.2*(m[4]-a[4]));close(out[5],a[5]-.4*(m[5]-a[5]));
    }
  }
});

test('分轴跟随 · 局部和世界的绝对与相对模式，匹配偏移后原位不跳',()=>{
  for(const space of ['local','world'])for(const relative of [true,false]){
    const c={...rule,bones:['child'],relative,space,origin:[17,39],mix:0};
    const offset=solve(c).follows.aim.match;
    for(const mix of [.2,.6,1])same(solve({...c,mix,offset}).world.get('child'),rest.get('child'));
  }
});

test('分轴跟随 · 两轴实际长度、剪切角和角度解耦，缩放不得经过零点',()=>{
  const c={...rule,space:'local',bones:['child'],relative:true,mixes:{scaleY:1,shear:1,x:-.5}};
  const {local}=solve(c),before=bones[2],after=local.get('child');
  close(after.shear,24);close(after.angle,9);close(after.x,54);
  const length=b=>b.scaleY/Math.cos(b.shear*Math.PI/180);
  close(length(after),length(before)*length(bones[3]));
  assert.throws(()=>solve({...c,offset:{scaleY:-10}}),/缩放/);
  assert.throws(()=>solve({...c,offset:{shear:70}}),/剪切/);
});

test('分轴跟随 · 可反向的权重帧、总混合、撤销与发布模型读回',()=>{
  const m=dial(),s=documentSession(m);
  const c={...rule,from:'lever',bones:['dial'],mixes:{x:-1},mix:.5};
  const set=value=>s.dispatch({op:'constraint.set',value});
  set(c);
  for(const value of [{...c,mixes:{z:2}},{...c,bones:['dial','dial']},{...c,from:'lever',bones:['rail']},
    {...c,channels:['x']},{...c,space:'pixel'}])assert.throws(()=>set(value));
  for(const [t,v] of [[1,-1],[2,1.25]])s.dispatch(propertyKey(m,'constraint','aim','followX',t,v));
  const actor=createInstance(loadModel(m));
  for(let i=0;i<=120;i++){
    const {follows:{aim:r},bones}=actor.seek(1+i/120).modeling;
    close(r.weights.x,(-1+2.25*i/120)*.5);
    close(bones.dial[4],r.before.x+r.weights.x*(r.input.x-r.before.x));
  }
  actor.dispose();s.dispatch({op:'undo'});
  assert.equal(m.animation.propertyTracks.find(r=>r.target==='aim').keys.length,1);
});
