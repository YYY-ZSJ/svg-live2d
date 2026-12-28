import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareEdit} from './ai-task.mjs';
import {sampleItems} from './ai-query.mjs';
import {loadPerformance} from './performance-files.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {fox} from './example-fox.mjs';
import {mixSamples,mixRate,stereoPcm} from './export-wave.mjs';

function mouthOnly(){
  const session=documentSession(blankProject('开口',256,256));
  session.dispatch({op:'param.set',id:'open',value:{min:0,max:1}});
  return session;
}

// Deterministic noise gate for envelope and sync tests. No microphone input.
function sound(){
  let n=13;
  const samples=Float32Array.from({length:mixRate*2},(_,i)=>{
    n=(Math.imul(n,1664525)+1013904223)>>>0;
    return i>mixRate*.25&&i<mixRate*1.5?(n/2**32-.5)*.7:0;
  });
  return Buffer.from(stereoPcm(samples));
}
const markers='time,shape\n0,sil\n0.25,A\n0.5,O\n0.75,M\n1,sil';

test('AI 表演 · 原声与 1 路或 4 路时标共用一个可编辑片段，包络不重复混音',()=>{
  const voice={id:'line',start:.25,data:sound().toString('base64')};
  for(const session of [mouthOnly(),documentSession(fox())]){
    const full=!!session.model.rig.parameters.wide;
    const before=structuredClone(session.model),mouth={cues:markers};
    const {draft,result,command}=prepareEdit(session,{performance:{voice,mouth}});
    assert.deepEqual(before,session.model);
    assert.equal(result.performance.mouth.tracks,full?4:1);
    const {animation}=draft.model,clip=animation.clips.find(c=>c.id==='line');
    assert.equal(clip.performance.kind,'audio');
    assert.equal(animation.layers.filter(l=>l.clip==='line').length,1);
    const q=sampleItems(draft.model,{times:[.75,1],params:full?['open','wide','round','closed']:['open']});
    assert.deepEqual(q.rows,full?[[.75,.8,.12,.8,0],[1,0,0,0,1]]:[[.75,.8],[1,0]]);
    const normal=prepareEdit(session,{performance:{voice}}).draft.model;
    assert.ok(sampleItems(normal,{times:[.75],params:['open']}).rows[0][1]>.3);
    assert.deepEqual(mixSamples(normal),mixSamples(draft.model));
    session.dispatch(command);
    const reopened=documentSession(JSON.parse(JSON.stringify(session.model)));
    reopened.dispatch({op:'undo'});
    assert.deepEqual(reopened.model.animation,before.animation);assert.deepEqual(reopened.model.resources,before.resources);
    reopened.dispatch({op:'redo'});assert.deepEqual(reopened.model.animation,draft.model.animation);
  }
});

test('AI 表演 · 录制保留实测时钟，按通道压键，默认不接管躯干与发束',()=>{
  const source=fox();
  source.rig.parameters.arm={min:0,max:1};source.pose.arm=0;
  source.animation.tracks.arm=[[0,0],[1,1]];
  const session=documentSession(source);
  const frames=[0,.1,.12,.31,.4,.5].map(t=>({time:3+t,pose:{yaw:t,blink:0,hair1:0,arm:0}}));
  const recording={frames,from:.1,to:.4,start:.2,tolerance:.001};
  const {draft,result}=prepareEdit(session,{performance:{recording},cues:[{at:.3,face:{blink:1}}]});
  assert.deepEqual(result.performance.recording,{id:'take',frames:4,tracks:2,keys:4});
  const take=draft.model.animation.clips.find(c=>c.id==='take');
  assert.ok(Math.abs(take.duration-.3)<1e-9);
  assert.deepEqual(Object.keys(take.tracks),['yaw','blink']);
  assert.deepEqual(draft.model.rig.physics,source.rig.physics);
  const query={times:[.2,.3,.4],params:['arm']};
  assert.deepEqual(sampleItems(draft.model,query).rows,sampleItems(source,query).rows);
  assert.equal(sampleItems(draft.model,{times:[.3],params:['blink']}).rows[0][1],1);
  const end=source.animation.duration;
  const longer=prepareEdit(session,{performance:{recording:{...recording,start:end,extend:true,channels:'all'}}});
  assert.ok(Math.abs(longer.draft.model.animation.duration-end-.3)<1e-8);
  assert.equal(longer.result.performance.recording.tracks,4);
});

test('AI 表演 · 引用相对计划的多种本地文件，传入网页的对象可直接试算',t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'performance-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const wav=sound(),config=path.join(folder,'input.json');
  fs.writeFileSync(path.join(folder,'source.wav'),wav);
  fs.writeFileSync(path.join(folder,'source.tsv'),'0\tX\n0.2\tD\n0.8\tA\n1\tX');
  const spec={mouth:{file:'source.tsv'},voice:{file:'source.wav'}};
  const request=loadPerformance(spec,config);
  assert.deepEqual(spec,{mouth:{file:'source.tsv'},voice:{file:'source.wav'}});
  const edit=prepareEdit(mouthOnly(),{performance:request});
  assert.equal(edit.result.performance.voice.seconds,1);
  assert.equal(sampleItems(edit.draft.model,{times:[.5],params:['open']}).rows[0][1],1);
  const plan=fileURLToPath(new URL('./examples/face-recording.json',import.meta.url));
  const payload=loadPerformance(JSON.parse(fs.readFileSync(plan)).performance,plan);
  assert.equal(payload.recording.frames.length,29);assert.ok(payload.mouth.cues.startsWith('time,shape'));
  assert.throws(()=>loadPerformance({mouth:{file:'missing.csv'}},config),{at:'performance.mouth.file'});
  assert.throws(()=>loadPerformance({mouth:{file:'source.tsv',cues:[]}},config),{at:'performance.mouth.file'});
});

test('AI 表演 · 无效帧、重名、时长不合与越界设置不改变源工程',()=>{
  const session=mouthOnly(),before=structuredClone(session.model);
  const frames=[{time:1,pose:{open:0}},{time:2,pose:{open:.1}}];
  const run=performance=>prepareEdit(session,{performance});
  assert.throws(()=>run({recording:{frames:[...frames,frames[0]]}}),{at:'performance.recording.frames[2]'});
  const outside=[...frames,{time:3,pose:{open:2}}];
  assert.throws(()=>run({recording:{frames:outside,from:1}}),{at:'performance.recording.frames[2]',message:/open/});
  assert.throws(()=>run({recording:{frames,start:4}}),{at:'performance.recording'});
  const mouth={id:'take',cues:markers,duration:1};
  assert.throws(()=>run({recording:{frames},mouth}),{at:'performance.mouth'});
  assert.throws(()=>run({voice:{data:sound().toString('base64')},mouth:{...mouth,duration:2}}),{at:'performance.voice'});
  assert.throws(()=>run({mouth:{...mouth,channels:{open:'open',wide:'open'}}}),{at:'performance.mouth'});
  assert.deepEqual(session.model,before);
});
