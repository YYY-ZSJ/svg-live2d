import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {documentSession} from './model.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {actorModel,actorTime} from './scene-model.mjs';
import {scenePlan} from './scene-plan.mjs';
import {shotProofFrames} from './scene-sheet.mjs';
import {createInstance,loadModel,runtimeModel} from './web-runtime.mjs';
import {fox} from './example-fox.mjs';
import {mixRate,stereoPcm} from './export-wave.mjs';
import {sceneMix} from './scene-audio.mjs';

const plan=fileURLToPath(new URL('examples/scene-instance/plan.json',import.meta.url));
const playback=model=>createInstance(loadModel(model),{physicsClock:'timeline'});

function example(t){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'scene-instance-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const file=f=>path.join(folder,f),read=f=>JSON.parse(fs.readFileSync(file(f)));
  const summary=scenePlan(plan,file('film.json'),'--model',file('library.json'),'--instance',file('actor.json'));
  function query(request,...args){
    fs.writeFileSync(file('request.json'),JSON.stringify({source:'film.json',...request}));
    return scenePlan(file('request.json'),...args.map(s=>s.startsWith('--')?s:file(s)));
  }
  return {file,read,query,summary,film:read('film.json')};
}

test('从溶解帧重开反放翻扣，保留出场的动作层和骨物理，库稿与出场稿各自可编辑',t=>{
  const {query,summary:{focus},read,film}=example(t);
  const actor=film.shots[1].actors[0],instance=read('actor.json'),library=read('library.json');
  assert.deepEqual([focus.absolute,focus.frame,focus.time,focus.mode,focus.clipWeight],[22,9,.52575,'overlay',1]);
  assert.ok(Math.abs(focus.clipTime-.256375)<1e-12);
  const {sceneInstance,...view}=instance.workspace;
  assert.deepEqual(view,{mode:'animation',playing:false,time:focus.time});
  assert.deepEqual([sceneInstance.shot,sceneInstance.actor,sceneInstance.model],[1,0,'free']);
  assert.deepEqual(instance.history,{cursor:0,entries:[]});
  assert.equal(library.history.cursor,1);
  assert.equal(library.animation.layers,undefined);
  const actual=actorModel(film,actor),forward=playback(actual),wrong=playback(library);
  assert.deepEqual(instance.animation,actual.animation);
  const length=instance.rig.bones.find(b=>b.id==='end').length;
  const errors=[];
  for(let i=0;i<actor.end-actor.start;i++){
    const seconds=actorTime(actor,i/film.fps,actual.animation.duration);
    const original=forward.seek(seconds).modeling,cold=playback(instance).seek(seconds).modeling;
    assert.deepEqual(cold.bones,original.bones);
    assert.deepEqual(cold.bonePhysics,original.bonePhysics);
    errors.push(boneDeviation(original.bones.end,wrong.seek(seconds).modeling.bones.end,length));
  }
  assert.ok(errors[9]>64&&errors[16]>1.5);
  const layer=instance.animation.layers.at(-1),session=documentSession(instance);
  session.dispatch({op:'motion-layer',...layer,weight:.4});
  assert.equal(session.model.animation.layers.at(-1).weight,.4);
  session.dispatch({op:'undo'});
  assert.deepEqual(session.model.animation,actual.animation);
  const edit={shot:1,actor:0,model:'free',resume:'actor.json',do:{ops:[{op:'project.set',title:'另稿'}]}};
  assert.throws(()=>query({edits:[edit]}),/不一致/);
  assert.equal(query({edits:[{...edit,resume:'library.json'}]}).revisions[0].revision,2);
});

test('绝对帧选第一幕、独立动作循环和单幕自动定位，局部帧与校样入口仍然有效',t=>{
  const {query,film,read}=example(t);
  const first=query({focus:{absolute:22,actor:0,shot:'抬起'}},'--instance','first.json').focus;
  assert.deepEqual([first.mode,first.frame,first.time],['master',22,22/24]);
  assert.deepEqual(read('first.json').animation,film.models[0].model.animation);
  const edits=[{shot:1,actor:0,overlay:null,loop:true,rate:1.75}];
  const focus={actor:'free',absolute:29};
  const {focus:detail}=query({edits,focus},'--instance','clip.json','--model','original.json');
  assert.deepEqual(shotProofFrames(film,focus,detail),[29]);
  assert.deepEqual([detail.mode,detail.shot,detail.frame],['clip',1,16]);
  assert.ok(Math.abs(detail.time-(.057+16/24*1.75-1))<1e-12);
  assert.equal(detail.clipTime,detail.time);
  const clip=read('clip.json');
  assert.equal(clip.workspace.time,detail.time);
  assert.ok(clip.animation.loop);
  assert.deepEqual(clip.animation.tracks,{});
  assert.ok(read('original.json').animation.tracks.clock);
  query({edits,focus:{shot:1,actor:0,frame:16}},'--instance','local.json');
  assert.deepEqual(read('local.json'),clip);
  assert.deepEqual(query({focus:{absolute:29}}).focus,query({focus:{shot:1,frame:17}}).focus);
});

test('转场选择不得歧义，拒绝出场范围外的帧、重复目标及写入失败后的半份交付',t=>{
  const {query,file,film,read}=example(t);
  const focus={shot:1,actor:0,absolute:22};
  for(const [patch,reason] of [
    [{shot:undefined},/转场重叠/],[{frame:4},/只能指定一个/],[{absolute:11},/指定幕/],
    [{absolute:12},/出场范围/],[{absolute:37},/超出影片/],[{actor:undefined},/演员/],
    ...[-1,.5,'22',null,2**53].map(absolute=>[{absolute},/非负整数/])
  ])assert.throws(()=>query({focus:{...focus,...patch}},'--instance','bad.json'),reason);
  assert.throws(()=>query({focus},'--instance','bad.png'),/JSON/);
  assert.throws(()=>query({focus},'--instance','film.json'),/已存在/);
  assert.throws(()=>query({focus},'--model','bad.json','--instance','bad.json'),/不同的输出/);
  assert.throws(()=>query({focus},'bad.json','--model','part.json','--instance','missing/a.json'),/ENOENT/);
  assert.equal(fs.existsSync(file('bad.json')),false);
  assert.equal(fs.existsSync(file('part.json')),false);
  assert.deepEqual(read('film.json'),film);
});

test('拒绝拿库稿、过期编排或其他演员的副本回装，保护主轴时长和画幅',t=>{
  const {query,file,read,film}=example(t);
  const edit={shot:1,actor:0,fork:'return',instance:'actor.json'};
  const reject=(patch,reason,prefix=[])=>{
    assert.throws(()=>query({edits:[...prefix,{...edit,...patch}]},'bad.json'),reason);
    assert.equal(fs.existsSync(file('bad.json')),false);
  };
  reject({shot:0},/出场编排/);
  reject({shot:undefined},/shot、actor/);
  reject({actor:undefined},/shot、actor/);
  reject({fork:undefined},/fork/);
  reject({fork:'free'},/已有模型/);
  reject({do:{}},/未知字段 do/);
  reject({resume:'library.json'},/未知字段 resume/);
  reject({instance:'library.json'},/出场编排/);
  reject({},/出场编排/,[{shot:1,actor:0,rate:1.2}]);
  const changed=read('actor.json');
  changed.animation.duration=2;
  fs.writeFileSync(file('long.json'),JSON.stringify(changed));
  reject({instance:'long.json'},/时长/);
  const wide=read('actor.json');
  wide.view[2]++;
  fs.writeFileSync(file('wide.json'),JSON.stringify(wide));
  reject({instance:'wide.json'},/画幅/);
  const updated=read('film.json');
  updated.models.at(-1).model.rig.constraints.at(-1).forceX++;
  fs.writeFileSync(file('modified.json'),JSON.stringify(updated));
  assert.throws(()=>query({source:'modified.json',edits:[edit]}),/出场编排/);
  assert.deepEqual(read('film.json'),film);
});

test('改稿历史可继续，下一轮重开按新模型核对，不会重复附加同一层',t=>{
  const {query,file,read}=example(t);
  const focus={shot:1,actor:0,absolute:22},edit={shot:1,actor:0,fork:'b',instance:'fixed.json'};
  const session=documentSession(read('actor.json'));
  session.dispatch({op:'motion-layer',id:'scene',clip:'flip',weight:.6});
  fs.writeFileSync(file('fixed.json'),JSON.stringify(session.model));
  query({edits:[edit],focus},'b.json','--model','undo.json','--instance','next.json');
  const next=read('next.json'),restored=documentSession(read('undo.json'));
  assert.deepEqual(next.animation,session.model.animation);
  restored.dispatch({op:'undo'});
  assert.deepEqual(restored.model.animation,read('actor.json').animation);
  const doEdit={shot:1,actor:0,model:'b',resume:'undo.json',do:{ops:[{op:'project.set',title:'近景'}]}};
  query({source:'b.json',focus,edits:[doEdit]},'--model','continued.json');
  assert.equal(read('continued.json').history.cursor,2);
  const again=instance=>query({source:'b.json',focus,edits:[{...edit,fork:'c',instance}]},'--model','twice.json');
  assert.throws(()=>again('fixed.json'),/出场编排/);
  again('next.json');
  assert.deepEqual(read('twice.json').animation,session.model.animation);
});

test('同一只狐狸第二次反放出场回装，保留原声、分幕音效、总轨、字幕和摆链',t=>{
  const {query,file,read}=example(t);
  const samples=new Float32Array(8*mixRate);
  samples[2*mixRate]=.5;
  const wav=Buffer.from(stereoPcm(samples));
  fs.writeFileSync(file('voice.json'),JSON.stringify(fox(wav)));
  fs.writeFileSync(file('tick.wav'),wav);
  const cue={sound:'tap',offset:.9,volume:.5};
  const focus={shot:1,actor:0,absolute:23,parameters:['hair2']};
  const overlay={start:.1,end:2.8,offset:2.1,rate:-1.5,weight:.7,fadeIn:.1};
  const {focus:before}=query({source:undefined,models:{fox:'voice.json'},sounds:{tap:'tick.wav'},
    music:[{...cue,pan:-.5}],shots:[{frames:24,actors:['fox']},
      {frames:25,transition:{kind:'dissolve',frames:6},audio:[{...cue,pan:.5}],
        captions:[{start:0,end:15,text:'听。'}],camera:[{frame:12,scale:1.2}],
        actors:[{model:'fox',offset:.057,rate:1.25,clip:'speech',overlay}]}],focus},
    'voice-film.json','--instance','take.json');
  const original=read('voice-film.json'),take=read('take.json');
  const edit={shot:1,actor:0,fork:'reply',instance:'take.json'};
  const request={source:'voice-film.json',edits:[edit],focus};
  const result=query(request,'reply.json','--model','after.json');
  assert.deepEqual(result.focus.parameters,before.parameters);
  assert.equal(result.focus.time,before.time);
  const restored=read('reply.json'),expected=structuredClone(original);
  expected.models.push({id:'reply',model:runtimeModel(take)});
  const actor=expected.shots[1].actors[0];
  actor.model='reply';actor.clip='';delete actor.overlay;
  assert.deepEqual(restored,JSON.parse(JSON.stringify(expected)));
  const audio=sceneMix(original);
  assert.deepEqual(sceneMix(restored),audio);
  const performance={repair:{from:.18,to:.48,values:{open:.63}}};
  const fix={shot:1,actor:0,fork:'local',do:{performance}};
  const revised=query({...request,edits:[fix],focus:{...focus,parameters:['open']}},'local.json');
  assert.equal(revised.focus.parameters.open,.63);
  assert.deepEqual(sceneMix(read('local.json')),audio);
  const ops=[{op:'motion-layer',id:take.animation.layers.at(-1).id,volume:.1}];
  assert.throws(()=>query({...request,edits:[{...fix,do:{performance,ops}}]}),/原声/);
  original.shots[1].actors[0].volume=0;
  assert.notDeepEqual(sceneMix(original),audio);
  take.animation.layers.at(-1).volume=.1;
  fs.writeFileSync(file('quieter.json'),JSON.stringify(take));
  assert.throws(()=>query({...request,edits:[{...edit,instance:'quieter.json'}]}),/原声/);
});
