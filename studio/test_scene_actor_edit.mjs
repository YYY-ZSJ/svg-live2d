import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {scenePlan} from './scene-plan.mjs';
import {actorModel,actorTime} from './scene-model.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareEdit} from './ai-task.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {boneDeviation} from './pose-bake.mjs';

const here=f=>fileURLToPath(new URL(f,import.meta.url));
const latch=here('examples/ai-latch.svgrig.json');
const setup={width:240,height:190,models:{a:latch},shots:[
  {frames:24,actors:[{model:'a',scale:1}]},{frames:24,actors:[{model:'a',scale:1}]}]};
const source='ribbon.scene.json',focus={shot:1,actor:0,frame:12};
const edit={shot:1,actor:0,model:'a',fork:'night',do:{revision:0,
  paint:[{id:'gem',attrs:{fill:'#33ddff'}}],adjust:{kind:'constraints',ids:['drag.end'],set:{forceX:-1450}}}};

function workspace(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scene-actor-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=f=>path.join(dir,f),raw=f=>fs.readFileSync(file(f)),read=f=>JSON.parse(raw(f));
  const plan=(body,...args)=>{
    fs.writeFileSync(file('plan.json'),JSON.stringify(body));
    return scenePlan(file('plan.json'),...args.map(f=>f.startsWith('--')?f:file(f)));
  };
  return {file,read,raw,plan};
}

function endFrames(film,shot){
  const actor=film.shots[shot].actors[0],model=actorModel(film,actor);
  const runtime=createInstance(loadModel(model),{physicsClock:'timeline'});
  return Array.from({length:film.shots[shot].frames},(_,i)=>
    runtime.seek(actorTime(actor,i/film.fps,model.animation.duration)).modeling.bones.end);
}

test('分离第二幕绶带扣，试算与重开一致，原模型、第一幕和其 24 帧摆链不动',t=>{
  const {file,plan,read,raw}=workspace(t);
  plan(setup,source);
  const bytes=raw(source),before=read(source);
  const point=plan({source,focus:{pick:{frame:36,pixels:[240,190],points:[[172,89]]}}}).focus.samples[0].candidates[0];
  assert.deepEqual([point.shot,point.actor,point.local,point.time,point.point],[1,0,12,.5,[172.5,89.5]]);
  const request={source,edits:[edit],focus};
  const draft=plan(request);
  assert.equal(fs.existsSync(file('trial.scene.json')),false);
  assert.deepEqual(draft.forks,[{shot:1,actor:0,from:'a',model:'night',base:0,revision:1,commands:2}]);
  const saved=plan(request,'trial.scene.json','--model','night.json');
  assert.deepEqual(saved,{...draft,file:file('trial.scene.json'),model:file('night.json')});
  assert.equal(saved.focus.absolute,36);
  const back=plan({source:'trial.scene.json',focus},'--model','again.json');
  assert.deepEqual(saved.focus,back.focus);
  assert.deepEqual(raw(source),bytes);
  const after=read('trial.scene.json'),expected=structuredClone(before);
  expected.shots[1].actors[0].model='night';
  assert.deepEqual({...after,models:after.models.slice(0,-1)},expected);
  const next=after.models.at(-1).model;
  assert.match(JSON.stringify(next.source),/#33ddff/);
  assert.equal(next.rig.constraints.find(r=>r.id==='drag.end').forceX,-1450);
  assert.deepEqual(next.animation,before.models[0].model.animation);
  const unchanged=endFrames(before,0);
  assert.deepEqual(endFrames(after,0),unchanged);
  assert.deepEqual(endFrames(before,1),unchanged);
  const length=next.rig.bones.find(b=>b.id==='end').length;
  const delta=endFrames(after,1).map((b,i)=>boneDeviation(unchanged[i],b,length));
  assert.ok(Math.abs(Math.max(...delta)-1.3583507772306729)<1e-6);
  assert.equal(delta.indexOf(Math.max(...delta)),6);

  const session=documentSession(read('night.json'));
  assert.equal(session.model.history.cursor,1);
  session.dispatch({op:'undo'});
  sessionCheck(session,before.models[0].model);
  session.dispatch({op:'redo'});
  sessionCheck(session,next);
  assert.deepEqual(read('again.json'),{...next,history:{cursor:0,entries:[]}});
});
function sessionCheck(session,model){
  for(const key of ['source','animation','rig'])assert.deepEqual(session.model[key],model[key]);
}

function recordedEyes(){
  const model=blankProject('回眸',180,120);
  for(const id of ['blinkL','blinkR']){
    model.rig.parameters[id]={min:0,max:1};
    model.pose[id]=0;
  }
  const frames=[0,1,0,1,0].map((blinkL,i)=>({time:10+i/4,pose:{blinkL,blinkR:i===2?1:0}}));
  return prepareEdit(documentSession(model),{timeline:{reset:true,duration:1,loop:false},
    performance:{recording:{frames}}}).draft.model;
}
for(const overlay of [undefined,{start:0,rate:-1,offset:1,weight:.75}]){
  test('只修第二幕录制中的左眼，校验与成片一致，可撤销重开 · '+(overlay?'反放叠加':'单独选片'),t=>{
    const {plan,read,file}=workspace(t),actor={model:'a',clip:'take',overlay};
    fs.writeFileSync(file('eyes.json'),JSON.stringify(recordedEyes()));
    const watch={...focus,parameters:['blinkL','blinkR']},value=overlay?.weight??1;
    plan({fps:24,models:{a:'eyes.json'},shots:[{frames:24,actors:[actor]},{frames:24,actors:[actor]}]},source);
    const before=read(source);
    const repair={from:.25,to:.75,channels:['blinkL']},values={blinkL:value,blinkR:value};
    const edit={shot:1,actor:0,fork:'patched',do:{performance:{repair},expect:[{at:.5,values}]}};
    const request={source,edits:[edit],focus:watch};
    const trial=plan(request);
    assert.deepEqual(trial.focus.parameters,values);
    assert.equal(trial.forks[0].instance,true);
    const saved=plan(request,'after.json','--model','role.json','--instance','again.json');
    assert.deepEqual(saved.focus,trial.focus);
    assert.deepEqual(plan({source:'after.json',focus:watch}).focus.parameters,values);
    const after=read('after.json'),session=documentSession(read('role.json'));
    assert.deepEqual(after.models[0],before.models[0]);
    assert.deepEqual(after.shots[0],before.shots[0]);
    const {overlay:removed,...placement}=before.shots[1].actors[0];
    assert.deepEqual(after.shots[1].actors[0],{...placement,model:'patched',clip:''});
    assert.deepEqual(read('again.json').animation,session.model.animation);
    session.dispatch({op:'undo'});
    assert.deepEqual(session.model.animation,actorModel(before,before.shots[1].actors[0]).animation);
    session.dispatch({op:'redo'});
    assert.deepEqual(session.model.animation,read('role.json').animation);
  });
}

test('选片的局部表演不覆盖角色库或静默丢弃已有历史',t=>{
  const {plan,file,raw}=workspace(t);
  fs.writeFileSync(file('eyes.json'),JSON.stringify(recordedEyes()));
  plan({fps:24,models:{a:'eyes.json'},shots:[{frames:24,actors:[{model:'a',clip:'take'}]}]},source);
  const before=raw(source),repair={from:.25,to:.75,channels:['blinkL']};
  const change={shot:0,actor:0,model:'a',do:{performance:{repair}}};
  for(const patch of [{},{fork:'next',resume:'eyes.json'}]){
    assert.throws(()=>plan({source,edits:[{...change,...patch}]},'bad.json'),
      e=>e.at==='edits[0].do.performance.repair'&&/fork.*resume/.test(e.message));
  }
  assert.equal(fs.existsSync(file('bad.json')),false);
  assert.deepEqual(raw(source),before);
});

test('独立角色再次修改后按唯一模型引用装回，影片中两次改动均可见',t=>{
  const {plan,file,read}=workspace(t);
  plan(setup,source);
  plan({source,edits:[edit],focus},'trial.scene.json','--model','night.json');
  const trial='trial.scene.json';
  const {matches,next}=plan({source:trial,focus:{find:'night',kind:'actor'}}).focus;
  assert.deepEqual(matches.map(m=>[m.shot,m.actor,m.model]),[[1,0,'night']]);
  assert.equal(next,undefined);
  const {draft}=prepareEdit(documentSession(read('night.json')),{revision:1,
    adjust:{kind:'constraints',ids:['drag.end'],set:{forceX:-735}}});
  assert.equal(draft.model.history.cursor,2);
  fs.writeFileSync(file('night2.json'),JSON.stringify(draft.model));
  plan({source:trial,models:{night:'night2.json'},focus},'final.scene.json');
  assert.equal(plan({source:'final.scene.json',focus}).focus.revision,2);
  const full=read('final.scene.json');
  assert.deepEqual(full.models[0],read(source).models[0]);
  assert.deepEqual(full.shots,read(trial).shots);
  const role=full.models.find(m=>m.id==='night').model;
  assert.equal(role.rig.constraints.find(c=>c.id==='drag.end').forceX,-735);
  assert.match(JSON.stringify(role.source),/#33ddff/);
});

test('同一独立出场可直接返修，续接历史须核对内容、版本和当前模型名',t=>{
  const {plan,file,read,raw}=workspace(t);
  plan(setup,source);
  const trial='trial.scene.json',role='night.json';
  plan({source,edits:[edit],focus},trial,'--model',role);
  const second={shot:1,actor:0,model:'night',resume:role,do:{revision:1,
    adjust:{kind:'constraints',ids:['drag.end'],set:{forceX:-735}}}};
  const req={source:trial,edits:[second],focus};
  const saved=plan(req,'new.scene.json','--model','new.json');
  assert.deepEqual(saved.revisions,[{shot:1,actor:0,from:'night',model:'night',base:1,revision:2,commands:1}]);
  assert.equal(saved.forks,undefined);
  const after=read('new.scene.json');
  assert.equal(after.models.length,2);
  assert.deepEqual(after.models[0],read(source).models[0]);
  assert.deepEqual(after.shots,read(trial).shots);
  const s=documentSession(read('new.json'));
  assert.equal(s.model.history.cursor,2);
  for(const model of [read(role),read(source).models[0].model]){
    s.dispatch({op:'undo'});sessionCheck(s,model);
  }
  s.dispatch({op:'redo'});s.dispatch({op:'redo'});sessionCheck(s,after.models[1].model);
  const again={...second,resume:undefined};
  plan({source,edits:[edit,again],focus},'once.scene.json','--model','once.json');
  assert.deepEqual(read('once.scene.json'),after);
  assert.deepEqual(read('once.json'),read('new.json'));
  plan({...req,edits:[again]},'solo.scene.json','--model','solo.json');
  assert.deepEqual(read('solo.scene.json'),after);
  assert.equal(read('solo.json').history.cursor,1);
  const before=raw(trial),other=read(role);
  other.rig.constraints.find(c=>c.id==='drag.end').forceX=200;
  fs.writeFileSync(file('wrong.json'),JSON.stringify(other));
  for(const [patch,reason] of [[{resume:'wrong.json'},e=>e.at==='edits[0].resume'&&/不一致/.test(e.message)],
    [{resume:'new.json'},/不一致/],[{model:'a'},/当前使用模型/],[{model:undefined},/model/]]){
    assert.throws(()=>plan({...req,edits:[{...second,...patch}]},'bad.json','--model','bad-role.json'),reason);
  }
  assert.equal(fs.existsSync(file('bad.json'))||fs.existsSync(file('bad-role.json')),false);
  assert.deepEqual(raw(trial),before);
});

test('“微光”保留叠加时钟、音轨和角色库的原动作层，拒绝删去当前片段',t=>{
  const {plan,file,read}=workspace(t);
  scenePlan(here('examples/scene-plan.json'),file(source));
  const before=read(source),base=before.models.find(m=>m.id==='b').model;
  const fork={shot:'回应',actor:'b',model:'b',fork:'b2'};
  const focus={shot:'回应',actor:1,frame:40};
  const edit={...fork,do:{revision:11,paint:[{id:'native-path-18',attrs:{fill:'#368bd8'}}]}};
  const out=plan({source,edits:[edit],focus},'reply.scene.json','--model','b2.json');
  assert.deepEqual([out.focus.model,out.focus.revision,out.focus.clip,out.focus.overlay],['b2',12,'dialogue',{start:.2}]);
  const after=read('reply.scene.json'),person=read('b2.json');
  assert.ok(base.resources['audio/line.wav']);
  assert.deepEqual(person.resources,base.resources);
  assert.deepEqual(person.animation,base.animation);
  assert.deepEqual(after.shots[1].actors[1],{...before.shots[1].actors[1],model:'b2'});
  for(const film of [before,after]){
    const actor=film.shots[1].actors[1];
    assert.notDeepEqual(actorModel(film,actor).animation,person.animation);
  }
  const ops=[...base.animation.layers.filter(l=>l.clip==='dialogue').map(l=>({op:'motion-layer-remove',id:l.id})),
    {op:'motion-clip-remove',id:'dialogue'}];
  assert.throws(()=>plan({source,edits:[{...fork,do:{ops}}]},'bad.json'),/缺少动作 dialogue/);
  assert.equal(fs.existsSync(file('bad.json')),false);
});

test('演员重名须用序号，错误版本、模型、字段或共用模型被替换时拒绝整批修改',t=>{
  const {plan,file,read,raw}=workspace(t);
  plan({...setup,shots:[setup.shots[0],{frames:24,actors:['a','a']}]},source);
  const original=raw(source);
  for(const [patch,reason] of [
    [{shot:undefined},/shot、actor/],[{actor:undefined},/shot、actor/],[{actor:'a'},/多个匹配/],
    [{model:'other'},/当前使用模型 a/],[{fork:'a'},/全新的模型/],[{fork:undefined},/全新的模型/],
    [{do:undefined},/内嵌角色/],[{do:{...edit.do,revision:2}},/版本冲突/],
    [{do:{adjust:{kind:'constraints',ids:['drag.end'],set:{space:'invalid'}}}},/数字或开关/],
    [{do:{paint:[{id:'bad',attrs:{fill:'#224466'}}]}},e=>e.at==='edits[0].do.paint[0].bad.fill']
  ]){
    assert.throws(()=>plan({source,focus,edits:[{...edit,...patch}]},'bad.json','--model','bad-role.json'),reason);
  }
  assert.throws(()=>plan({source,models:{a:latch},edits:[edit]},'bad.json'),/替换全部引用/);
  assert.throws(()=>plan({source,edits:[edit,{...edit,fork:'other'}]},'bad.json'),/当前使用模型 night/);
  assert.equal(fs.existsSync(file('bad.json')),false);
  assert.equal(fs.existsSync(file('bad-role.json')),false);
  assert.deepEqual(raw(source),original);
  plan({source,edits:[{...edit,actor:1}]},'ok.json');
  assert.deepEqual(read('ok.json').shots[1].actors.map(a=>a.model),['a','night']);
});

test('--model 可单独提取，需指定演员，写入失败不留下半套文件',t=>{
  const {plan,file,read,raw}=workspace(t);
  plan(setup,source);
  const original=raw(source);
  const info=plan({source,focus},'--model','a.json');
  assert.deepEqual([info.focus.actor,info.focus.model,info.focus.revision],[0,'a',0]);
  assert.deepEqual(read('a.json'),{...read(source).models[0].model,history:{cursor:0,entries:[]}});
  assert.throws(()=>plan({source},'--model','b.json'),/指定一个演员/);
  assert.throws(()=>plan({source,focus},'--model','b.png'),/JSON/);
  for(const [name,reason] of [[source,/目标已存在/],['a.json',/目标已存在/],['b.json',/不同的输出文件/],['missing/role.json',/ENOENT/]]){
    assert.throws(()=>plan({source,focus,edits:[edit]},'b.json','--model',name),reason);
    assert.equal(fs.existsSync(file('b.json')),false);
  }
  assert.deepEqual(raw(source),original);
});
