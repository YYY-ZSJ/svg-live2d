import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {scenePlan,scenePlanHelp} from './scene-plan.mjs';
import {checkFilm,actorModel,actorTime} from './scene-model.mjs';
import {sceneMix} from './scene-audio.mjs';
import {sampleMotion} from './motion-runtime.mjs';
import {fox} from './example-fox.mjs';
import {scout} from './example-scout.mjs';
import {mixRate,stereoPcm} from './export-wave.mjs';

function workspace(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scene-plan-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=f=>path.join(dir,f),write=(f,d)=>fs.writeFileSync(file(f),JSON.stringify(d));
  write('A.svgrig.json',fox());write('B.svgrig.json',scout());
  const samples=new Float32Array(mixRate);samples[0]=.36;
  fs.writeFileSync(file('bell.wav'),stereoPcm(samples));
  const plan={title:'夜间来信',models:{a:'A.svgrig.json',b:'B.svgrig.json'},groups:{night:'#0a1b40'},
    sounds:{bell:'bell.wav'},shots:[
      {name:'来信',frames:36,background:'night',camera:[{frame:35,scale:1.18}],
        actors:[{model:'a',x:290},{model:'b',x:930,keys:[{frame:23,x:810,curve:'linear'}]}],audio:[{sound:'bell',start:8}]},
      {name:'应答',frames:48,transition:{kind:'dissolve',frames:5},actors:[
        {model:'a',start:2,offset:.15,clip:'listen',overlay:{start:.3,weight:.74}}]}]};
  return {file,write,plan,read:f=>JSON.parse(fs.readFileSync(file(f)))};
}

test('AI 分场 · 两幕源资产相对计划，直接预检、组合输出和指定帧采样',t=>{
  const {file,write,read,plan}=workspace(t);
  write('plan.json',plan);
  const summary=scenePlan(file('plan.json'),file('film.scene.json'),'--html',file('film.html'));
  assert.equal(summary.frames,79);assert.equal(summary.timeline[1].start,31);
  assert.ok(fs.readFileSync(file('film.html'),'utf8').includes('夜间来信'));
  assert.equal(scenePlan(file('film.scene.json')).frames,79);
  const film=checkFilm(read('film.scene.json')),a=film.shots[1].actors[0];
  assert.ok(sceneMix(film)[8*mixRate/12]>.3);
  write('pick.json',{source:'film.scene.json',focus:{shot:'应答',actor:'a',frame:17,parameters:['yaw','gaze']}});
  const brief=scenePlan(file('pick.json')),m=actorModel(film,a),time=actorTime(a,17/film.fps,m.animation.duration);
  const pose=sampleMotion(m,time);
  assert.equal(brief.focus.absolute,50);
  assert.deepEqual(brief.focus.parameters,{yaw:pose.yaw,gaze:pose.gaze});
  assert.ok(Buffer.byteLength(JSON.stringify(brief))<500);
  assert.ok(Buffer.byteLength(JSON.stringify(scenePlanHelp))<1400);
});

test('分场叠加可单独保留发梢惯性，重开与再编辑不影响同源演员',t=>{
  const {file,write,read,plan}=workspace(t);
  const overlay={start:.3,end:1.2};
  plan.shots=[{frames:48,actors:['a',{model:'a',clip:'listen',overlay},
    {model:'a',clip:'listen',overlay:{...overlay,drivePendulums:false}}]}];
  write('pair.json',plan);
  scenePlan(file('pair.json'),file('film.json'));
  const film=checkFilm(read('film.json'));
  const [original,follow,keep]=film.shots[0].actors.map(a=>actorModel(film,a));
  for(const t of [.1,.3,.7,1.2,1.25,1.9]){
    const a=sampleMotion(original,t),b=sampleMotion(follow,t),c=sampleMotion(keep,t);
    assert.equal(c.yaw,b.yaw);
    for(const key of ['hair1','hair2','hair3'])assert.equal(c[key],a[key]);
    if(t===.7)assert.notEqual(b.yaw,a.yaw);
    if(t===1.25)assert.notEqual(b.hair1,a.hair1);
  }
  const change=value=>({source:'film.json',edits:[{shot:0,actor:2,overlay:{drivePendulums:value}}]});
  write('resume.json',change(true));
  scenePlan(file('resume.json'),file('both.json'));
  const both=read('both.json');
  assert.deepEqual(both.shots[0].actors[2].overlay,overlay);
  assert.deepEqual(both.models,film.models);
  write('bad.json',change(0));
  assert.throws(()=>scenePlan(file('bad.json'),file('invalid.json')),/edits\[0\].*drivePendulums/);
  assert.equal(fs.existsSync(file('invalid.json')),false);
});

test('AI 分场 · 按局部序号改一个键和一层权重，保留其它层与前后切线',t=>{
  const {file,write,read,plan}=workspace(t);
  write('plan.json',plan);scenePlan(file('plan.json'),file('initial.json'));
  const edits=[{shot:0,actor:'b',frame:23,y:350},{shot:'应答',actor:0,overlay:{weight:.36}}];
  write('change.json',{source:'initial.json',edits,focus:{shot:0,actor:1,frame:23}});
  const report=scenePlan(file('change.json'),file('final.json'));
  assert.equal(report.focus.transform.y,350);
  const expected=read('initial.json');
  expected.shots[0].actors[1].keys[1][1].y=350;
  expected.shots[1].actors[0].overlay.weight=.36;
  assert.deepEqual(read('final.json'),expected);
  assert.equal(read('initial.json').shots[1].actors[0].overlay.weight,.74);
  write('camera.json',{source:'final.json',edits:[{shot:1,frame:8,scale:1.2}],focus:{shot:1,frame:8}});
  assert.equal(scenePlan(file('camera.json')).focus.transform.scale,1.2);
});

test('AI 分场 · 错误指向条目，两个目的位置均禁止覆盖，失败无半份输出',t=>{
  const {file,write,plan}=workspace(t);
  const run=()=>scenePlan(file('input.json'),file('new.json'),'--html',file('new.html'));
  plan.shots[1].actors[0].clip='bad';
  write('input.json',plan);assert.throws(run,{at:'shots[1].actors[0]',message:/bad/});
  delete plan.shots[1].actors[0].overlay;plan.shots[1].actors[0].clip='listen';
  write('input.json',{...plan,edits:[{shot:1,actor:'a',frame:46,x:1}]});assert.throws(run,/edits\[0\].*frame/);
  write('input.json',{...plan,focus:{shot:0,actor:1,parameters:['bad']}});assert.throws(run,/focus.*bad/);
  write('input.json',{...plan,edits:[{shot:0,actor:'a',sacle:3}]});assert.throws(run,/edits\[0\].*sacle/);
  assert.ok(!fs.existsSync(file('new.json'))&&!fs.existsSync(file('new.html')));
  write('input.json',plan);
  assert.throws(()=>scenePlan(file('input.json'),file('new.json'),'--html',file('missing/doc.html')));
  assert.ok(!fs.existsSync(file('new.json')));
  write('new.html',42);assert.throws(run,/已存在/);
  assert.ok(!fs.existsSync(file('new.json')));assert.equal(fs.readFileSync(file('new.html'),'utf8'),'42');
  assert.throws(()=>scenePlan(file('input.json'),file('input.json')),/已存在/);
});

test('AI 分场 · 错误文件头、误删、列表类型与相机键都能定位',t=>{
  const {file,write,plan}=workspace(t);
  const bad=(input,at)=>{
    write('plan.json',input);assert.throws(()=>scenePlan(file('plan.json')),{at});
  };
  write('a.png',true);
  bad({...plan,groups:{night:{layers:['a.png']}}},'groups.night.layers[0]');
  bad({...plan,edits:[{shot:0,remove:true,frame:0,scale:1}]},'edits[0]');
  bad({...plan,shots:[{actors:'a'}]},'shots[0].actors');
  bad({...plan,shots:[{camera:[{frame:-1}]}]},'shots[0].camera[0]');
  write('long.json',{shots:Array.from({length:10},()=>({frames:24}))});
  const result=scenePlan(file('long.json'));
  assert.equal(result.shots,10);assert.equal(result.timeline.length,8);assert.equal(result.truncated,true);
});

test('AI 分场 · 仓库短计划与命令行 stdin 可复跑，焦点只返回所需参数',t=>{
  const {file,read}=workspace(t);
  const here=name=>fileURLToPath(new URL(name,import.meta.url));
  const run=(args,input,cwd=path.dirname(file('in.json')))=>{
    const p=spawnSync(process.execPath,[here('cli.mjs'),'scene-plan',...args],
      {cwd,input,encoding:'utf8'});
    assert.equal(p.status,0,p.stderr);return JSON.parse(p.stdout);
  };
  const result=run([here('examples/scene-plan.json'),'reply.scene.json']);
  assert.equal(result.frames,120);assert.equal(result.models,2);assert.equal(result.shots,2);
  const sample=run(['-'],JSON.stringify(scenePlanHelp.examples[0]),here('../'));
  assert.equal(sample.frames,result.frames);assert.deepEqual(sample.clips,result.clips);
  const plan=scenePlanHelp.examples[1];
  const edit=run(['-','new.scene.json'],JSON.stringify(plan));
  assert.equal(edit.focus.absolute,88);
  assert.equal(edit.focus.transform.x,895);
  assert.deepEqual(Object.keys(edit.focus.parameters),plan.focus.parameters);
  assert.ok(edit.focus.parameters.mouthOpen>.95);
  const final=read('new.scene.json');
  assert.equal(final.shots[1].actors[1].keys.pop()[0],40);
  assert.deepEqual(final,read('reply.scene.json'));
});

test('分场声音 · 只平移一个音效并压低峰值，转场后的绝对帧与 WAV 对齐',t=>{
  const {file,write,read,plan}=workspace(t);
  plan.shots[1].audio=[{sound:'bell',start:8,volume:3.5}];
  plan.music=[{sound:'bell',start:54}];
  write('plan.json',plan);
  const initial=scenePlan(file('plan.json'),file('master.json'));
  assert.deepEqual(initial.music,['bell']);
  assert.deepEqual(initial.timeline.map(s=>s.audio),[['bell'],['bell']]);
  const focus={shot:'应答',cue:'bell'};
  write('listen.json',{source:'master.json',focus});
  const before=scenePlan(file('listen.json')).focus;
  assert.deepEqual(before.range,[39,51]);
  assert.equal(before.clipped,1);assert.equal(before.firstClip,39);
  assert.ok(before.peak[0]>1.25&&before.peak[1]===0);
  write('tune.json',{source:'master.json',edits:[{...focus,shift:-2,volume:.6}],focus});
  const result=scenePlan(file('tune.json'),file('fixed.json'),'--wav',file('sample.wav'),'--html',file('review.html'));
  const next=result.focus;
  assert.equal(next.clipped,0);assert.equal(next.firstClip,null);
  assert.deepEqual(next.range,[37,49]);assert.equal(next.samples,24000);assert.equal(next.peakFrame,37);
  assert.equal(result.wav,file('sample.wav'));
  assert.ok(next.peak[0]>.21&&next.peak[0]<.22);
  const expected=read('master.json'),fixed=read('fixed.json');
  Object.assign(expected.shots[1].audio[0],{start:6,end:18,volume:.6});
  assert.deepEqual(expected,fixed);
  assert.equal(read('master.json').shots[1].audio[0].start,8);
  const bytes=fs.readFileSync(file('sample.wav'));
  assert.deepEqual(bytes,Buffer.from(stereoPcm(sceneMix(fixed,...next.range))));
  assert.equal(bytes.readUInt32LE(24),48000);
  assert.equal(bytes.length,next.samples*4+44);
});

test('分场声音 · 总轨和分幕分开处理，完整混音保持分数帧率样本边界',t=>{
  const {file,write,read,plan}=workspace(t);
  plan.fps=29.97;
  plan.music=[{sound:'bell',start:17,volume:2}];
  write('sub.json',{...plan,edits:[{cue:0,shift:2,pan:.25}],focus:{mix:[7,30]}});
  const p=scenePlan(file('sub.json'),file('master.json'),'--wav',file('range.wav'));
  const film=read('master.json');
  assert.equal(film.music[0].start,19);assert.equal(film.shots[0].audio[0].start,8);
  const full=scenePlan(file('master.json'),'--wav',file('whole.wav')).focus;
  const sample=i=>Math.round(i*mixRate/plan.fps);
  assert.equal(full.samples,sample(p.frames));
  assert.equal(p.focus.samples,sample(30)-sample(7));
  const range=fs.readFileSync(file('range.wav')).subarray(44);
  const wav=fs.readFileSync(file('whole.wav')).subarray(44);
  assert.deepEqual(range,wav.subarray(4*sample(7),4*sample(30)));
  write('remove.json',{source:'master.json',edits:[{cue:'bell',remove:true}],focus:{shot:1,mix:true}});
  const muted=scenePlan(file('remove.json'),file('removed.json'));
  assert.deepEqual(read('removed.json').music,[]);
  assert.deepEqual(muted.focus.range,[31,79]);
});

test('分场声音 · 多条同源需指定序号，越界和冲突不留半份文件',t=>{
  const {file,write,plan}=workspace(t);
  plan.shots[0].audio.push({sound:'bell',start:20});
  const run=(...opts)=>scenePlan(file('plan.json'),file('new.json'),...opts);
  for(const [row,error] of [
    [{cue:'bell',volume:.6},/多个匹配/],[{cue:1,shift:33},/帧范围/],[{cue:0,offset:70},/偏移/],
    [{cue:0,volume:9},/音量/],[{cue:0,start:0,shift:3},/shift/],[{cue:0,sound:'missing'},/找不到声音/],
    [{cue:0,remove:true,pan:.1},/未知字段/]
  ]){
    write('plan.json',{...plan,edits:[{shot:0,...row}]});
    assert.throws(()=>run('--wav',file('check.wav')),{at:'edits[0]',message:error});
  }
  for(const focus of [{cue:'none'},{shot:0,mix:[1,40]},{shot:0,actor:0,cue:1},{mix:false}]){
    write('plan.json',{...plan,focus});
    assert.throws(()=>run('--wav',file('check.wav')),{at:'focus'});
  }
  write('plan.json',plan);
  assert.throws(()=>run('--wav',file('new.json')),/不同/);
  assert.throws(()=>run('--wav',file('bell.wav')),/已存在/);
  assert.throws(()=>run('--wav',file('check.wav'),'--html',file('empty/review.html')));
  assert.ok(!fs.existsSync(file('new.json'))&&!fs.existsSync(file('check.wav')));
});

test('分场声音 · 跨计量分块核对叠声和带符号 PCM 边界，不将 −1 误报为削波',t=>{
  const {file,write}=workspace(t),fps=29.97;
  const tone=new Float32Array(4800);
  tone[0]=.5;tone[1]=-.5;
  fs.writeFileSync(file('tap.wav'),stereoPcm(tone));
  let start=660;
  while(Math.round(start*mixRate/fps)>start*mixRate/fps)start++;
  const cue={sound:'tap',start};
  write('pair.json',{fps,sounds:{tap:'tap.wav'},shots:[{frames:start+6,audio:[cue,cue]}],focus:{mix:true}});
  const first=scenePlan(file('pair.json')).focus;
  const second=scenePlan(file('pair.json'),'--wav',file('pair.wav')).focus;
  assert.deepEqual(first,second);
  assert.deepEqual(first.peak,[1,1]);
  assert.equal(first.firstClip,start);assert.equal(first.peakFrame,start);
  assert.equal(first.clipped,1);
});
