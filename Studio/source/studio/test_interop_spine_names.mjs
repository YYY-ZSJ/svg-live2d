import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {assetCommand} from './interop-asset.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {ensembleScene,ensemblePlan,cueScene,fired} from './test_interop_event_fixture.mjs';
import {openPulse} from './test_interop_slot_fixture.mjs';

const format='spine-4.2';
const json=v=>JSON.parse(JSON.stringify(v));
const exportNames=(model,options)=>exportFormat(model,format,options);
const clip=(id,value=44)=>({op:'motion-clip',id,duration:1,tracks:{},propertyTracks:[
  {id:'turn',target:'root',kind:'bone',channel:'angle',keys:[[0,0],[1,value]]}
]});
function load(data,animation=false){
  const model=blankProject('小转台',128,128),session=documentSession(model);
  const plan=prepareImport(model,format,json(data),{animation});
  assert.deepEqual(plan.report.losses,[]);
  session.dispatch(plan.command);
  return {model,session};
}

function scene(names,animation){
  const turn=value=>({bones:{root:{rotate:[{time:0,value:0},{time:1,value}]}}});
  return load({skeleton:{spine:'4.2.22'},bones:[{name:'root',length:20}],
    animations:Object.fromEntries(names.map((n,i)=>[n,turn(i+8)]))},animation);
}

test('同名原生骨轨和导入袖片同时参与混合，外部回编两个片段都在，撤回保持 34 次触发',()=>{
  const {model}=ensembleScene(),old=structuredClone(model);
  const {data,report}=exportMixedSpine(model,ensemblePlan);
  assert.deepEqual(model,old);
  assert.equal(report.animations,7);assert.equal(report.renamed,1);
  assert.ok(report.losses.some(s=>s.includes('loop → loop_2')));
  const original=exportNames(cueScene().model,{animation:'take'}).data.animations.loop;
  const {loop,loop_2:turn,take}=data.animations;
  assert.deepEqual(loop,original);
  assert.equal(turn.bones.base.rotate[1].value,-36);
  assert.equal(take.events.length,34);
  assert.ok(take.drawOrder&&take.bones&&take.attachments&&take.slots);
  const s=documentSession(json(openPulse(data).model));
  assert.deepEqual(fired(s.model).map(e=>[e.at,e.name,e.payload.int]),fired(model).map(e=>[e.at,e.name,e.payload.int]));
  const write=()=>exportNames(s.model);
  const before=write().data.animations;
  assert.deepEqual(Object.keys(before),Object.keys(data.animations));
  assert.equal(write().report.renamed,undefined);
  s.dispatch({op:'motion-key',clip:'SpineClip.loop_2',name:'Spine.base.angle',time:.5,value:12});
  const result=write();
  assert.equal(result.data.animations.loop_2.bones.base.rotate[1].value,-12);
  assert.deepEqual(result.data.animations.loop,before.loop);
  assert.deepEqual(result.data.animations.take,before.take);
  s.dispatch({op:'undo'});
  assert.equal(write().data.animations.loop_2.bones.base.rotate[1].value,-36);
  s.dispatch({op:'redo'});
  assert.equal(write().data.animations.loop_2.bones.base.rotate[1].value,-12);
  s.dispatch({op:'motion-key',name:'SpineSlot.sleeve',time:.375,value:0});
  assert.equal(write().report.masterEdit,'take / 附件切换');
});

test('全量预留已有后缀和特殊动作名，调换片段顺序不影响归属，原地重导不继续增名',()=>{
  const names=['loop','__proto__','constructor','手/升起','hasOwnProperty','0','loop_2'];
  const {model,session}=scene(names);
  session.dispatch({op:'batch',commands:[clip('loop'),clip('loop_3',15),clip('hasOwnProperty',20)]});
  const {data,report}=exportNames(model);
  const a=data.animations;
  assert.equal(report.renamed,2);
  assert.equal(Object.keys(a).length,10);
  for(const [i,name] of names.entries())assert.equal(a[name].bones.root.rotate[1].value,i+8);
  assert.equal(a.loop_3.bones.root.rotate[1].value,-15);
  assert.equal(a.loop_4.bones.root.rotate[1].value,-44);
  assert.equal(a.hasOwnProperty_2.bones.root.rotate[1].value,-20);
  const alternative=structuredClone(model);
  alternative.animation.clips.reverse();
  assert.deepEqual(exportNames(alternative).data.animations,a);
  const round=exportNames(load(data).model);
  assert.deepEqual(round.report.losses,[]);
  assert.deepEqual(json(round.data.animations),json(a));
});

test('同名主轴仍回写原激活动作并标明骨轨改变，另取动作名时不覆盖备用片段',()=>{
  const {model,session}=scene(['loop','idle'],'loop');
  assert.deepEqual(exportNames(model).report.losses,[]);
  session.dispatch({op:'motion-key',name:'Spine.root.angle',time:1,value:-3});
  const current=exportNames(model),alt=exportNames(model,{animation:'idle'});
  assert.equal(current.report.animations,2);
  assert.equal(current.report.masterEdit,'loop / 骨轨');
  assert.deepEqual(current.report.losses,[]);
  assert.equal(current.data.animations.loop.bones.root.rotate[1].value,3);
  assert.deepEqual(alt.data.animations.idle_2,current.data.animations.idle);
  assert.deepEqual(alt.data.animations.idle,current.data.animations.loop);
  assert.equal(alt.data.animations.loop.bones.root.rotate[1].value,8);
  assert.throws(()=>exportNames(model,{animation:false}),e=>e.at==='asset.options.animation');
  session.dispatch(clip('idle'));
  const pair=exportNames(model,{animation:'idle'});
  assert.equal(pair.report.renamed,2);
  assert.deepEqual(pair.data.animations.idle_2,current.data.animations.idle);
  assert.equal(pair.data.animations.idle_3.bones.root.rotate[1].value,-44);
  const reordered=structuredClone(model);
  reordered.animation.clips.reverse();
  assert.deepEqual(exportNames(reordered,{animation:'idle'}).data.animations,pair.data.animations);
});

test('无贴图的同名冲突单独触发严格拒写，允许改名时按短入口预演、回查两条动作',async t=>{
  const {model,session}=scene(['loop']);
  session.dispatch(clip('loop'));
  const path=mkdtempSync(join(tmpdir(),'spine-names-'));
  t.after(()=>rmSync(path,{force:true,recursive:true}));
  const src=join(path,'model.json'),out=join(path,'family.spine.json'),text=JSON.stringify(model);
  writeFileSync(src,text);
  const strict='{"requireClean":true}';
  const preview=await assetCommand(['plan-export',src,'spine',strict,'issues','重名']);
  assert.equal(preview.ready,false);
  assert.equal(preview.issues,1);
  assert.match(preview.rows[0].issue,/loop → loop_2/);
  await assert.rejects(()=>assetCommand(['export',src,'spine',out,strict]),e=>e.at==='asset.options.requireClean');
  assert.ok(!existsSync(out));
  const save=await assetCommand(['export',src,'spine',out]);
  assert.equal(save.renamed,1);
  assert.equal(save.bytes,preview.bytes);
  assert.deepEqual((await assetCommand([out,'clips','loop'])).rows.map(r=>r.clip),['loop','loop_2']);
  assert.equal(readFileSync(src,'utf8'),text);
});
