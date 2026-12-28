import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {cueScene,fired} from './test_interop_event_fixture.mjs';
import {openPulse,pulseFixture} from './test_interop_slot_fixture.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {documentSession} from './model.mjs';
import {assetCommand} from './interop-asset.mjs';
import {exportFormat} from './interop.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';

const mixed={events:true,slots:true,orders:true,deforms:true,tolerance:.0002,snapSteps:true};
const run=(model,bake=mixed)=>exportMixedSpine(model,{animation:'take',bake});
const visible=model=>fired(model).map(({at,name,payload})=>({at,name,payload}));
const group=(rows,at)=>rows.filter(e=>e.at===at).map(e=>e.payload.int);

test('Spine 事件 · 反向双速、最低触发权重、原生同刻先后和循环接缝，保留原动作与主轴',()=>{
  const {model}=cueScene(),original=structuredClone(model);
  const expected=visible(model),old=run(model,{...mixed,events:false});
  assert.equal(expected.length,34);
  assert.equal(visible(openPulse(old.data).model).length,1);
  assert.ok(old.report.losses.some(s=>s.includes('层 lead')&&s.includes('事件')));
  const {data,report}=run(model),{take,...clips}=data.animations;
  const {take:oldTake,...previous}=old.data.animations;
  assert.deepEqual(clips,previous);
  assert.deepEqual(take,{...oldTake,events:take.events});
  assert.deepEqual(model,original);
  assert.equal(report.bake.eventKeys,34);
  assert.equal(report.bake.eventCoincident,19);
  assert.equal(report.bake.eventLayers,3);
  assert.equal(report.bake.firstSilentLayer,'quiet');
  assert.equal(report.bake.eventSilentLayers,1);
  assert.ok(!report.losses.some(s=>s.includes('未合入主轴')));
  assert.deepEqual(group(expected,.375),[3,7,8,7,8,7,8]);
  assert.deepEqual(group(expected,.5625),[9,1,2,9]);
  assert.deepEqual(group(expected,1),[2,1]);
  assert.deepEqual(group(expected,3),[2]);
  assert.deepEqual(visible(openPulse(data).model),expected);
  assert.deepEqual(visible(openPulse(run(model,{events:true}).data).model),expected);
  assert.deepEqual(data.events['fx/latch'],{audio:'fx/latch.wav'});
});

function play(model){
  const stream=[],actor=createInstance(loadModel(model),{onEvent(e){
    if(e.type==='event')stream.push({elapsed:e.elapsed,name:e.name,payload:e.payload});
  }});
  try{
    actor.update(0);
    for(let i=0;i<96;i++)actor.update(1/16);
    return stream;
  }finally{actor.dispose();}
}

test('Spine 事件 · 原生 SDK 跨两轮的逐步回调、导回单键修改、撤销和再次写出',()=>{
  const {model}=cueScene(),{data}=run(model),reopened=openPulse(data).model;
  const expected=play(model);
  assert.equal(expected.length,69);
  assert.deepEqual(play(reopened),expected);
  const session=documentSession(JSON.parse(JSON.stringify(reopened)));
  const original=structuredClone(session.model.animation.clips);
  const hit=session.model.animation.events.filter(e=>e.time===.375)[4];
  session.dispatch({op:'motion-event',id:hit.id,payload:{...hit.payload,int:44}});
  const rewritten=exportFormat(session.model,'spine-4.2');
  assert.ok(rewritten.report.losses.some(s=>s.includes('同名片段事件')));
  assert.deepEqual(group(fired(openPulse(rewritten.data).model),.375),[3,7,8,7,44,7,8]);
  assert.deepEqual(session.model.animation.clips,original);
  session.dispatch({op:'undo'});
  assert.deepEqual(play(session.model),expected);
  session.dispatch({op:'redo'});
  assert.deepEqual(group(fired(session.model),.375),[3,7,8,7,44,7,8]);
});

test('Spine 事件 · 短查询预演同刻命中，严格模式阻止元数据损失，保存后回查事件音量',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'event-import-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'show.json'),out=join(dir,'take.spine.json'),art=join(dir,'art.json'),dest=join(dir,'replay.json');
  const source=JSON.stringify(cueScene().model),f=pulseFixture();
  writeFileSync(path,source);writeFileSync(art,JSON.stringify(f.model));
  const spec=requireClean=>JSON.stringify({animation:'take',bake:mixed,requireClean});
  const preview=await assetCommand(['plan-export',path,'spine',spec(false),'events','take','7','2']);
  assert.deepEqual(preview.rows.map(e=>e.int),[3,7,8,7,8,7,8]);
  assert.ok(preview.rows.every(e=>e.time===.375));
  assert.equal(preview.matched,34);
  const save=clean=>assetCommand(['export',path,'spine',out,spec(clean)]);
  await assert.rejects(()=>save(true),e=>e.at==='asset.options.requireClean');
  assert.equal(existsSync(out),false);
  assert.equal((await save(false)).bytes,preview.bytes);
  await assetCommand(['import',art,out,dest,JSON.stringify({...f.options,animation:'take'})]);
  for(const file of [out,dest]){
    const [clip]=(await assetCommand([file,'clips','take'])).rows;
    assert.equal(clip.events,34);
    const [hit]=(await assetCommand([file,'events','fx/latch.wav'])).rows;
    assert.deepEqual([hit.int,hit.float,hit.value,hit.volume,hit.balance],[9,1.125,'cue-9',.75,-.25]);
  }
  assert.equal(readFileSync(path,'utf8'),source);
});
