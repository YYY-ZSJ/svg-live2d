import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {runAI} from './ai-cli.mjs';

const timeline={reset:true,duration:3,loop:false};
const tracks={turn:[[0,4,[.2,.1,.8,1]],[1,8,'step'],[3,1]],smile:[[0,.2],[2,.8]]};

test('主轴动作对象和直接写键一致，首姿、曲线、选轨与复制可组合',()=>{
  const s=documentSession(modelingFixture()),original=structuredClone(s.model);
  const from={title:'回眸',animation:{duration:3,tracks}};
  const loaded=prepareEdit(s,{timeline,keys:{from,firstPose:true}});
  const expanded=prepareEdit(s,{timeline,keys:{params:tracks,firstPose:true}});
  assert.deepEqual(loaded.command,expanded.command);
  assert.deepEqual(loaded.times,expanded.times);
  const params={bend:{copy:'turn',delay:.1,lockEnds:true}};
  const part=prepareEdit(s,{timeline,keys:{from:from.animation,channels:['turn'],params}});
  assert.deepEqual(part.command,prepareEdit(s,{timeline,keys:{params:{...params,turn:tracks.turn}}}).command);
  assert.deepEqual(part.draft.model.animation.tracks.bend[1],[1.1,8,'step']);
  assert.deepEqual(s.model,original);
});

test('复合来源须显式选通道，冲突和未知来源不改稿',()=>{
  const s=documentSession(modelingFixture()),original=structuredClone(s.model);
  const from={tracks,propertyTracks:[{id:'cuff'}]};
  const tryKeys=keys=>prepareEdit(s,{keys});
  assert.throws(()=>tryKeys({from}),/channels/);
  const part=tryKeys({from,channels:['turn']});
  assert.deepEqual(part.command,tryKeys({params:{turn:tracks.turn}}).command);
  for(const keys of [{from:'a.json'},{channels:['turn']},{from:{tracks:[]}},
    {from:{tracks},params:{turn:[]}}, {from:{tracks},times:[0],columns:{smile:[1]}},
    {from:{tracks:{turn:{}}},firstPose:true},
    ...[null,[],['turn','turn'],['no'],['toString'],[1]].map(channels=>({from,channels}))]){
    assert.throws(()=>tryKeys(keys),/keys\./);
  }
  assert.deepEqual(s.model,original);
});

test('相对请求文件读取表演，保留原件，撤销重开和错误路径可查',async t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'ai-take-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const file=name=>path.join(folder,name);
  const source=file('原稿.json'),request=file('写入.json'),out=file('成稿.json');
  fs.writeFileSync(source,JSON.stringify(modelingFixture()));
  const body=JSON.stringify({timeline,keys:{from:'回头 表演.json',firstPose:true}});
  fs.writeFileSync(request,body);
  const run=()=>runAI([source,'do',request,'--out',out]);
  await assert.rejects(run(),e=>e.at==='keys.from'&&!!e.hint);
  assert.equal(fs.existsSync(out),false);
  const text='\uFEFF'+JSON.stringify({animation:{tracks}});
  fs.writeFileSync(file('回头 表演.json'),text);
  const original=fs.readFileSync(source,'utf8');
  const result=await run();
  assert.equal(result.revision,1);
  assert.equal(fs.readFileSync(file('回头 表演.json'),'utf8'),text);
  assert.equal(fs.readFileSync(source,'utf8'),original);
  const reopened=documentSession(JSON.parse(fs.readFileSync(out,'utf8')));
  assert.deepEqual(reopened.model.animation.tracks,tracks);
  assert.equal(reopened.model.pose.turn,4);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.animation,JSON.parse(original).animation);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.animation.tracks,tracks);
});

test('参数动作试算不写盘，保存不覆盖，按原时长和循环重新载回',async t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'ai-roundtrip-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const file=name=>path.join(folder,name),source=file('原稿.json'),output=file('原键.motion.json');
  const base=prepareEdit(documentSession(modelingFixture()),{timeline,keys:{params:tracks}}).draft.model;
  const stored=JSON.stringify(base);
  fs.writeFileSync(source,stored);
  const save=(...args)=>runAI([source,'motion',...args]);
  const preview=await save();
  assert.equal(preview.mode,'preview');
  assert.deepEqual(fs.readdirSync(folder),['原稿.json']);
  assert.equal(preview.copied,2);
  const {duration,loop,out,mode}=await save('--out',output);
  assert.equal(mode,'saved');assert.equal(out,output);
  assert.equal(duration,timeline.duration);assert.equal(loop,timeline.loop);
  const saved=fs.readFileSync(out,'utf8');
  assert.deepEqual(JSON.parse(saved).animation,{duration,loop,tracks});
  const fresh=file('重新打开.json');
  await runAI([source,'do',JSON.stringify({timeline:{reset:true,duration,loop},keys:{from:output}}),'--out',fresh]);
  const exact=file('按文件重开.json');
  await runAI([source,'do',JSON.stringify({timeline:{reset:true,fromKeys:true},keys:{from:output}}),'--out',exact]);
  assert.deepEqual(JSON.parse(fs.readFileSync(exact,'utf8')),JSON.parse(fs.readFileSync(fresh,'utf8')));
  const reopened=documentSession(JSON.parse(fs.readFileSync(fresh,'utf8')));
  assert.deepEqual(reopened.model.animation.tracks,tracks);
  for(const args of [['--out',out],['--out',source],['--apply'],['--out'],['--audit'],['--out',file('错写.png')],['--out',fresh,'--out',output]])
    await assert.rejects(save(...args),/已存在|--out/);
  await assert.rejects(save('{"channels":["missing"]}','--out',file('空.json')),e=>e.at==='motion.channels');
  assert.ok(!fs.existsSync(file('空.json')));
  const selected=await save('{"channels":["smile"]}','--out',file('笑.json'));
  assert.deepEqual(JSON.parse(fs.readFileSync(selected.out,'utf8')).animation.tracks,{smile:tracks.smile});
  assert.equal(fs.readFileSync(source,'utf8'),stored);
  assert.equal(fs.readFileSync(out,'utf8'),saved);
});

test('整段按文件回载保留尾部静止，不把选轨、缺省时钟或冲突设置当作整段',()=>{
  const s=documentSession(modelingFixture()),before=structuredClone(s.model);
  const duration=7.526299999999988,from={duration,loop:false,tracks},reset={reset:true,fromKeys:true};
  const trial=(timeline,keys)=>prepareEdit(s,{timeline,keys});
  const task=trial(reset,{from});
  assert.deepEqual(task.command,trial({reset:true,duration,loop:false},{from}).command);
  assert.equal(task.draft.model.animation.duration,duration);
  assert.equal(task.draft.model.animation.loop,false);
  for(const spec of [{fromKeys:true},{...reset,duration},{...reset,loop:true},{...reset,fromKeys:1}])
    assert.throws(()=>trial(spec,{from}),e=>e.at==='timeline.fromKeys');
  for(const keys of [{from,channels:['turn']},{from,clip:'idle'},{from:{tracks}},{from:{...from,loop:1}},{from:{...from,duration:'8'}},{}])
    assert.throws(()=>trial(reset,keys),e=>e.at==='timeline.fromKeys');
  assert.deepEqual(s.model,before);
});
