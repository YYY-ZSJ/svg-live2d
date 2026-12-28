import test from 'node:test';
import assert from 'node:assert/strict';
import {fox} from './example-fox.mjs';
import {documentSession} from './model.mjs';
import {actorModel,actorTime,checkFilm,newFilm} from './scene-model.mjs';
import {sceneMix} from './scene-audio.mjs';
import {composeScene} from './scene-recipe.mjs';
import {filmHistory} from './scene-edit.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {mixRate,stereoPcm} from './export-wave.mjs';

test('L09 · 在实例上叠加表情，主轴、原有语音和倒序跳转与原生动作层一致',()=>{
  const model=fox(),s=documentSession(model);
  s.dispatch({op:'motion-clip',id:'glance',duration:1,tracks:{gaze:[[0,-.4],[.5,.69],[1,-1]]}});
  const f=newFilm(model),a=f.shots[0].actors[0],original=structuredClone(model.animation);
  const overlay={start:.47,end:3.7,offset:.29,rate:1.6,weight:.65,fadeIn:.13,fadeOut:.23,loop:true};
  Object.assign(a,{clip:'glance',overlay,offset:.2,rate:1.35,loop:true});
  const reference=structuredClone(model);
  documentSession(reference).dispatch({op:'motion-layer',id:'layer2',clip:a.clip,...overlay});
  const result=actorModel(checkFilm(f),a);
  assert.equal(result.animation.duration,4);
  assert.equal(result.animation.layers.length,2);
  for(const t of [3.7,3.68,.469,.47,.49,0,4,1,...Array.from({length:241},(_,i)=>actorTime(a,i/24,4))])
    assert.deepEqual(sampleAuthoredMotion(result,t),sampleAuthoredMotion(reference,t));
  assert.deepEqual(model.animation,original);
  const alone=actorModel(f,{...a,overlay:undefined});
  assert.equal(alone.animation.duration,1);
  assert.equal(sampleAuthoredMotion(alone,.4).yaw,0);
  assert.notEqual(sampleAuthoredMotion(result,.4).yaw,0);
});

test('L09 · 同一角色同一语音的不同实例独立混音，不重复叠加已有的同片段层',()=>{
  const samples=new Float32Array(8*mixRate);
  samples[mixRate/2]=.5;
  const film=newFilm(fox(Buffer.from(stereoPcm(samples)))),shot=film.shots[0],a=shot.actors[0];
  a.clip='speech';a.overlay={start:.5,end:3.5,offset:.25,weight:.6,rate:1.5};
  shot.actors.push({...a,overlay:{...a.overlay,start:1.25,weight:.2}});
  const mixed=sceneMix(checkFilm(film));
  assert.ok(Math.abs(mixed[mixRate]-.3)<1e-6);
  assert.ok(Math.abs(mixed[2.5*mixRate]-.1)<1e-6);
  assert.equal(mixed[mixRate/2],0);
  assert.deepEqual(sceneMix(film,8,78),mixed.slice(8*4000,78*4000));
});

test('L09 · 叠加设置可撤销、重开和拦截无效引用、时段与权重',()=>{
  const h=filmHistory(newFilm(fox())),actor=f=>f.shots[0].actors[0];
  const apply=(overlay,clip='nod')=>h.edit(f=>Object.assign(actor(f),{clip,overlay}));
  const ok={start:.25,end:3,offset:.3,weight:.42,rate:-1,loop:true};
  apply(ok);
  h.undo();assert.equal(actor(h.film).overlay,undefined);
  h.redo();assert.deepEqual(actor(checkFilm(JSON.parse(JSON.stringify(h.film)))).overlay,ok);
  for(const bad of [null,[],true,{start:1,end:1},{end:5},{offset:4},{rate:0},{weight:2},{loop:2},{fadeIn:7}])
    assert.throws(()=>apply(bad));
  assert.throws(()=>apply(ok,''),/叠加/);
  assert.deepEqual(actor(h.film).overlay,ok);
});

test('分场反放只在新写入时选片尾，语音从末采样起播，旧文件的隐式零与显式零都保留',()=>{
  const samples=new Float32Array(8*mixRate);
  samples[samples.length-2]=.5;
  const film=newFilm(fox(Buffer.from(stereoPcm(samples))));
  const actor=f=>f.shots[0].actors[0];
  const edit=(f,overlay)=>composeScene({edits:[{shot:0,actor:0,clip:'speech',overlay}]},f,()=>{});
  const reversed=edit(structuredClone(film),{rate:-2});
  assert.deepEqual(actor(reversed).overlay,{rate:-2,offset:4});
  assert.equal(sceneMix(reversed,0,1)[0],.5);
  assert.deepEqual(actor(edit(reversed,{rate:1})).overlay,{rate:1,offset:0});
  assert.deepEqual(actor(edit(reversed,{rate:-1,offset:0})).overlay,{rate:-1,offset:0});
  for(const overlay of [{rate:-1},{rate:-1,offset:0}]){
    Object.assign(actor(film),{clip:'speech',overlay});
    const old=JSON.stringify(film),loaded=checkFilm(JSON.parse(old));
    assert.equal(actorModel(loaded,actor(loaded)).animation.layers.at(-1).offset,0);
    assert.ok(sceneMix(loaded,0,1).every(v=>v===0));
    assert.equal(JSON.stringify(loaded),old);
    edit(loaded,{rate:-2});
    assert.deepEqual(actor(loaded).overlay,{...overlay,rate:-2});
  }
});
