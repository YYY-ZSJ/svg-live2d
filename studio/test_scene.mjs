import test from 'node:test';
import assert from 'node:assert/strict';
import {frameRate,rateLabel,newFilm,newActor,newShot,totalFrames,locate,actorModel,actorTime,transformAt,checkFilm} from './scene-model.mjs';
import {changeCanvas,filmHistory,writeKey,removeKey,reorderShot,resizeShot} from './scene-edit.mjs';
import {sceneMix} from './scene-audio.mjs';
import {cameraMatrix} from './scene-stage.mjs';
import {at} from './geometry.mjs';
import {stereoPcm,mixRate} from './export-wave.mjs';
import {scout} from './example-scout.mjs';
import {fox} from './example-fox.mjs';

function cue(sound,end){
  return {sound,start:0,end,offset:0,rate:1,volume:.6,pan:0,fadeIn:0,fadeOut:0,loop:true};
}

test('L09 · 同一模型独立动作、镜头、引用更新、冲突回滚与重开',()=>{
  const h=filmHistory(newFilm(scout(),{fps:30}));
  h.edit(f=>{reorderShot(f,0,'copy');f.shots[1].actors[0].clip='slash';
    writeKey(f.shots[1].camera,23,{x:320,scale:2});});
  assert.equal(h.film.models.length,1);
  assert.equal(locate(h.film,23).index,0);assert.equal(locate(h.film,24).index,1);
  assert.equal(actorTime(h.film.shots[0].actors[0],.8,.8),0);
  assert.equal(actorModel(h.film,h.film.shots[1].actors[0]).animation.duration,.64);
  const second=h.film.shots[1],view=transformAt(second.camera,23);
  assert.deepEqual(at(cameraMatrix(h.film,view),[320,360]),[640,360]);
  const newer=scout();newer.rig.bones[0].x=112;
  h.edit(f=>{f.models[0]={id:'m1',model:newer};});
  const saved=checkFilm(JSON.parse(JSON.stringify(h.film)));
  for(const shot of saved.shots)assert.equal(actorModel(saved,shot.actors[0]).rig.bones[0].x,112);
  assert.throws(()=>h.edit(f=>{f.models[0]={id:'m1',model:fox()};}),/缺少动作/);
  assert.equal(h.film.models[0].model,newer);
  h.undo();assert.notEqual(h.film.models[0].model,newer);h.redo();assert.equal(h.film.models[0].model,newer);
  h.edit(f=>{resizeShot(f,1,60);changeCanvas(f,640,360,60);});
  assert.equal(h.film.shots[1].camera[1][0],119);
  assert.equal(totalFrames(h.film),168);
  h.edit(f=>{removeKey(f.shots[1].camera,119);reorderShot(f,1,'up');});
  assert.equal(h.film.shots[0].actors[0].clip,'slash');
  assert.throws(()=>h.edit(f=>removeKey(f.shots[0].camera,0)),/至少/);
});

test('L09 · 137 次非整数采样切点、双声道声像与全片音乐，分段截取逐样本一致',()=>{
  const f=newFilm(null,{fps:29});
  const samples=new Float32Array(2*mixRate);
  for(let i=0;i<mixRate;i++)samples[2*i]=samples[2*i+1]=i===0?.9:Math.sin(i*.2)*.2;
  f.sounds.push({id:'beat',mime:'audio/wav',data:Buffer.from(stereoPcm(samples)).toString('base64')});
  f.shots=Array.from({length:138},(_,i)=>{
    const shot=newShot(f,'镜头 '+i,1+i%3);
    shot.audio.push({...cue('beat',shot.frames),pan:-1});return shot;
  });
  f.music=[{...cue('beat',totalFrames(f)),pan:1,volume:.4,rate:.9,fadeOut:24}];
  const all=sceneMix(checkFilm(f)),cut=sceneMix(f,29,271);
  assert.equal(all.length,2*Math.round(totalFrames(f)*48000/29));
  assert.deepEqual(cut,all.slice(2*48000,2*Math.round(271*48000/29)));
  let frame=0;
  for(const shot of f.shots){
    const i=Math.round(frame*48000/29);
    assert.ok(all[2*i]>.25);frame+=shot.frames;
  }
  assert.ok(Math.abs(all.at(-1))<.00002);
});

test('L09 · 角色原声随实例起点、静音、倍速与循环同步',()=>{
  const a=new Float32Array(8*mixRate);a[2*mixRate]=.5;
  const f=newFilm(fox(Buffer.from(stereoPcm(a))),{fps:24}),shot=f.shots[0];
  const actor=shot.actors[0];actor.rate=2;actor.start=12;actor.volume=.8;
  shot.actors.push({...newActor(f,shot,'m1'),volume:0});
  const mixed=sceneMix(checkFilm(f));
  for(const i of [1,3])assert.ok(Math.abs(mixed[i*2*mixRate]-.4)<1e-6);
  assert.equal(mixed.filter(v=>Math.abs(v)>.01).length,2);
});

test('帧率换算使用绝对切点，137 次切换无累计漂移，截取混音逐样本一致',()=>{
  assert.equal(frameRate('29.97'),29.97);
  for(const bad of ['1/0',0,241,'2.2/1','NaN','24fps'])assert.throws(()=>frameRate(bad),/帧率/);
  const original=newFilm(null,{fps:24}),wav=new Float32Array(48000*2);
  wav[0]=1;
  original.sounds.push({id:'tap',mime:'audio/wav',data:Buffer.from(stereoPcm(wav)).toString('base64')});
  original.shots=Array.from({length:138},(_,i)=>{
    const s=newShot(original,'幕 '+i,5+i%4);
    s.audio.push(cue('tap',s.frames));
    return s;
  });
  original.music=[{...cue('tap',totalFrames(original)),start:137,pan:1}];
  for(const n of [24000,30000,60000]){
    const rate=n+'/1001',fps=n/1001,f=structuredClone(original);
    changeCanvas(f,640,360,rate);
    assert.equal(f.fps,fps);assert.equal(rateLabel(fps),rate);
    assert.equal(newShot(f,'一幕').frames,Math.round(4*fps));
    assert.equal(f.music[0].start,Math.round(137*n/(24*1001)));
    assert.equal(f.music[0].end,totalFrames(f));
    const all=sceneMix(checkFilm(f));
    const sample=t=>Math.round(t*48000*1001/n);
    let start=0,old=0;
    for(const [i,s] of f.shots.entries()){
      assert.equal(start,Math.round(old*n/(24*1001)));
      assert.equal(s.audio[0].end,s.frames);
      assert.ok(all[sample(start)*2]>.25);
      start+=s.frames;old+=original.shots[i].frames;
    }
    assert.equal(totalFrames(f),Math.round(totalFrames(original)*n/(24*1001)));
    assert.deepEqual(sceneMix(f,117,451),all.slice(sample(117)*2,sample(451)*2));
    assert.equal(all.length,2*sample(start));
  }
});

test('长片局部混音按绝对时钟考虑减法误差，短循环回到原 PCM 采样',()=>{
  const f=newFilm(null,{fps:25}),start=3*3600*f.fps+1,end=start+4;
  const pcm=new Float32Array(1600*2);
  pcm[0]=28671/32768;
  pcm[pcm.length-2]=-.875;
  f.sounds=[{id:'tick',mime:'audio/wav',data:Buffer.from(stereoPcm(pcm)).toString('base64')}];
  f.shots[0].frames=end;
  f.music=[{...cue('tick',end),start,rate:2,volume:.5}];
  const chunk=sceneMix(checkFilm(f),start,end);
  // 0.1 s at 2x spans six complete 1600-sample loops.
  assert.equal(chunk[4800*2],pcm[0]/2);
  assert.deepEqual(sceneMix(f,start+2,end),chunk.slice(2*mixRate/f.fps*2));
});

test('换算时保留角色片段与全局切点的相对帧，键重合时整步回滚',()=>{
  const h=filmHistory(newFilm(scout(),{fps:24}));
  h.edit(f=>{
    reorderShot(f,0,'copy');
    const s=f.shots[1],a=s.actors[0];
    a.start=5;
    writeKey(a.keys,3,{angle:22});writeKey(a.keys,a.end-6,{angle:0});
  });
  const prior=h.film;
  assert.throws(()=>h.edit(f=>changeCanvas(f,640,360,3)),/帧号|不足/);
  assert.equal(h.film,prior);
  h.edit(f=>changeCanvas(f,640,360,'30000/1001'));
  const b=h.film.shots[0].frames,a=h.film.shots[1].actors[0],origin=prior.shots[0].frames;
  assert.equal(b+a.start+a.keys[1][0],Math.round((origin+8)*30000/(24*1001)));
  assert.equal(a.keys.at(-1)[0],a.end-a.start-1);
});
