import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {fox} from './example-fox.mjs';
import {documentSession} from './model.mjs';
import {mixRate,stereoPcm} from './export-wave.mjs';
import {scenePlan} from './scene-plan.mjs';
import {checkFilm,newFilm,newShot,newActor,newSoundCue} from './scene-model.mjs';
import {scenePatch} from './scene-patch.mjs';

function fixture(){
  const film=newFilm(null,{width:240,height:136,fps:'30000/1001'});
  const a=newShot(film,'传声',17),b=newShot(film,'回声',15);
  film.shots=[a,b];
  b.transition={kind:'dissolve',frames:7};
  a.captions=[{start:8,end:16,text:'喂？'}];
  b.captions=[{start:1,end:9,text:'听到了。'}];
  film.groups=[{id:'sky',color:'#103858',layers:[]}];
  b.background='sky';
  const samples=new Float32Array(2400);
  samples[0]=.5;
  const sound={id:'tap',mime:'audio/wav',data:Buffer.from(stereoPcm(samples)).toString('base64')};
  film.sounds=[sound];
  b.audio=[{...newSoundCue(sound,1,b.frames,film.fps),end:9,loop:true}];
  return checkFilm(film);
}

function revised(film,edit){
  const copy=structuredClone(film);
  edit(copy);
  return scenePatch(film,checkFilm(copy));
}

function workspace(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scene-patch-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return name=>path.join(dir,name);
}

test('计划内预判与存盘两版对比相同，重复参数或旧片错误不写出新片',t=>{
  const file=workspace(t),source=file('first.scene.json'),next=file('new.json');
  fs.writeFileSync(source,JSON.stringify(fixture()));
  fs.copyFileSync(fileURLToPath(new URL('examples/scene-patch/revise.json',import.meta.url)),file('plan.json'));
  const {patch}=scenePlan(file('plan.json'),next,'--patch',source);
  assert.deepEqual(patch.video,[[11,19]]);
  assert.deepEqual(patch.audio,[[11,19]]);
  assert.deepEqual(patch.ranges,[{start:11,end:19,samples:[17618,30430]}]);
  assert.deepEqual(scenePlan(next,'--patch',source).patch,patch);
  const same=scenePlan(next,'--patch',next);
  assert.deepEqual(same.patch,{video:[],audio:[],ranges:[],why:[]});
  assert.ok(!same.timeline);
  assert.throws(()=>scenePlan(next,file('bad.json'),'--patch',source,'--patch',source),/scene-plan/);
  assert.throws(()=>scenePlan(next,file('bad.json'),'--patch',file('missing.json')),/--patch/);
  assert.equal(fs.existsSync(file('bad.json')),false);
});

test('同源出场的反放层无改回装不重出，改层权重保留完整物理回落并跳过同源第三幕',t=>{
  const file=workspace(t),write=(name,data)=>fs.writeFileSync(file(name),JSON.stringify(data));
  const sample=fileURLToPath(new URL('examples/scene-instance/plan.json',import.meta.url));
  scenePlan(sample,file('film.json'));
  const focus={shot:1,actor:0,absolute:22};
  write('shared.json',{source:'film.json',shots:[{frames:12,actors:['free']}],focus});
  const source=file('before.json');
  scenePlan(file('shared.json'),source,'--instance',file('actor.json'));
  write('back.json',{source:'before.json',edits:[{shot:1,actor:0,fork:'repair',instance:'actor.json'}]});
  const compare=()=>scenePlan(file('back.json'),'--patch',source).patch;
  assert.deepEqual(compare().ranges,[]);
  const draft=documentSession(JSON.parse(fs.readFileSync(file('actor.json'))));
  draft.dispatch({op:'motion-layer',id:'scene',clip:'flip',weight:.6});
  write('actor.json',draft.model);
  const patch=compare();
  assert.deepEqual(patch.video,[[13,37]]);
  assert.deepEqual(patch.audio,[]);
  assert.deepEqual(patch.ranges,[{start:13,end:37,samples:[26000,74000]}]);
});

test('分开计算画面和声音，跨叠化切点相邻合并，按绝对采样边界取一帧',()=>{
  const film=fixture(),shot=film.shots[1];
  shot.audio[0].start=3;shot.audio[0].end=4;
  shot.captions=[{start:2,end:3,text:'啊'}];
  const patch=revised(film,m=>{
    m.shots[1].audio[0].volume=.2;
    m.shots[1].captions[0].text='嗯';
  });
  assert.deepEqual(patch.video,[[12,13]]);
  assert.deepEqual(patch.audio,[[13,14]]);
  assert.deepEqual(patch.audioSamples,[[20821,22422]]);
  assert.deepEqual(patch.ranges,[{start:12,end:14,samples:[19219,22422]}]);
  const moved=revised(film,m=>Object.assign(m.shots[1].audio[0],{start:14,end:15}));
  assert.deepEqual(moved.audio,[[13,14],[24,25]]);
  assert.deepEqual(moved.video,[]);
  assert.deepEqual(moved.ranges.at(-1),{start:24,end:25,samples:[38438,40040]});
});

test('转场只换方式保留头尾帧和声音，镜头和背景只影响该幕，切点或画幅变化要求整片替换',()=>{
  const film=fixture();
  const wipe=revised(film,m=>m.shots[1].transition.kind='wipe-right');
  assert.deepEqual(wipe.video,[[10,17]]);
  assert.deepEqual(wipe.audio,[]);
  assert.deepEqual(revised(film,m=>m.shots[0].camera[0][1].x++).video,[[0,17]]);
  const lit=revised(film,m=>m.groups[0].color='#445566');
  assert.deepEqual(lit.video,[[10,25]]);
  assert.deepEqual(lit.audio,[]);
  assert.deepEqual(revised(film,m=>m.groups[0].name='灯下').ranges,[]);
  const cut=revised(film,m=>m.shots[1].transition.frames=6);
  assert.ok(cut.replace);
  assert.deepEqual(cut.ranges,[{start:0,end:26,samples:[0,41642]}]);
  const width=revised(film,m=>m.width++);
  assert.ok(width.replace);
  assert.deepEqual(width.audio,[]);
  assert.equal(revised(film,m=>m.fps=24).replace,true);
});

test('同源演员视觉、原声音量、出场时钟与静音插入分别判定',()=>{
  const samples=new Float32Array(8*mixRate);
  samples[2*mixRate]=.75;
  const film=newFilm(fox(Buffer.from(stereoPcm(samples)))),shot=film.shots[0];
  const first=shot.actors[0];
  Object.assign(first,{start:4,end:34,offset:.057,rate:1.25,clip:'speech',
    overlay:{start:.1,end:2.8,offset:2.1,rate:-1.5,weight:.7,fadeIn:.1}});
  const turn=revised(film,m=>m.shots[0].actors[0].mirror=true);
  assert.deepEqual(turn.video,[[4,34]]);
  assert.deepEqual(turn.audio,[]);
  const voice=revised(film,m=>m.shots[0].actors[0].volume=.25);
  assert.deepEqual(voice.video,[]);
  assert.deepEqual(voice.audio,[[4,34]]);
  const speed=revised(film,m=>m.shots[0].actors[0].rate=1);
  assert.deepEqual(speed.video,[[4,34]]);
  assert.deepEqual(speed.audio,speed.video);
  const insert=revised(film,m=>m.shots[0].actors.unshift({...newActor(m,shot,first.model),volume:0,start:0,end:8}));
  assert.deepEqual(insert.video,[[0,8]]);
  assert.deepEqual(insert.audio,[]);
  const prepared=revised(film,m=>m.models[0].model.title='试放');
  assert.deepEqual(prepared.ranges,[]);
});

test('字幕文件独立交付时保留差异，超过八个离散范围合并并告知原因',()=>{
  const film=fixture();
  film.captionStyle={visible:false};
  const patch=revised(film,m=>m.captions=Array.from({length:13},(_,i)=>({start:2*i,end:2*i+1,text:'响'})));
  assert.deepEqual(patch.video,[[0,25]]);
  assert.deepEqual(patch.audio,[]);
  assert.ok(patch.why.some(s=>s.includes('合并')));
});
