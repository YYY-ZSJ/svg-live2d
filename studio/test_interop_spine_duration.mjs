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
import {queryAsset} from './interop-asset-query.mjs';
import {motionEventsBetween} from './motion-events.mjs';
import {tailScene,hit,turn,stillPose} from './test_interop_tail_fixture.mjs';
import {openSleeve} from './test_interop_order_fixture.mjs';

const format='spine-4.2',json=v=>JSON.parse(JSON.stringify(v));
const write=model=>exportFormat(model,format,{animation:'take'});
const clips=data=>queryAsset('timing.spine.json',{format,data},['clips']).rows;
function open(data){
  const model=blankProject('停住再转',160,120),session=documentSession(model);
  session.dispatch(prepareImport(model,format,json(data),{animation:'take'}).command);
  return {model,session};
}

test('片尾停留 · 原骨曲线、阶跃和事件保持，源片段和主轴只各补一姿态，单精度时移可查',()=>{
  const {model}=tailScene(),before=structuredClone(model);
  const {data,report}=write(model);
  const merged=exportMixedSpine(model,{animation:'take',bake:{events:true}});
  assert.deepEqual(merged.data,data);
  assert.deepEqual(model,before);
  assert.deepEqual(report.losses,[]);
  assert.equal(report.tailHolds,3);
  assert.equal(report.tailTarget,'tick');
  assert.equal(report.tailMaxShift,Math.fround(1.24)-1.24);
  assert.deepEqual(clips(data).map(r=>[r.clip,r.duration]),[['held',1.25],['tick',Math.fround(1.24)],['take',1.25]]);
  const {take,held,tick}=data.animations;
  assert.deepEqual(take,held);
  assert.deepEqual(take.events,[{time:.25,name:'hit',int:7}]);
  const keys=take.bones.root.rotate;
  assert.deepEqual(json(keys[0].curve),[1/6,0,1/3,-40]);
  assert.deepEqual(keys.slice(1),[{time:.5,value:-40},{time:1.25,value:-40}]);
  assert.equal(tick.bones.root.rotate[0].curve,'stepped');
  assert.deepEqual(tick.bones.root.rotate.at(-1),{time:1.24,value:-40});
});

test('片尾停留 · 三轮播放不提前触发，重开后可单改末姿态、撤回和重做，重导不再补长',()=>{
  const {data}=write(tailScene().model),{model,session}=open(data);
  assert.equal(model.animation.duration,1.25);
  assert.deepEqual(motionEventsBetween(model,0,3.75).map(e=>e.elapsed),[.25,1.5,2.75]);
  const again=()=>write(model);
  assert.equal(again().report.tailHolds,undefined);
  const end=()=>again().data.animations.held.bones.root.rotate.at(-1);
  assert.deepEqual(end(),{time:1.25,value:-40});
  session.dispatch({op:'motion-key',clip:'SpineClip.held',name:'Spine.root.angle',time:1.25,value:18});
  assert.deepEqual(end(),{time:1.25,value:-18});
  assert.equal(again().data.animations.take.bones.root.rotate.at(-1).value,-40);
  session.dispatch({op:'undo'});
  assert.equal(end().value,-40);
  session.dispatch({op:'redo'});
  assert.equal(end().value,-18);
});

test('片尾停留 · 加权偏移压缩帧、非默认绘序和空附件均保留原末态',()=>{
  const {model,session}=openSleeve(null,false);
  for(const id of ['SpineClip.ripple','SpineClip.sweep']){
    const c=structuredClone(model.animation.clips.find(c=>c.id===id));
    c.propertyTracks[0].keys.pop();
    session.dispatch({op:'motion-clip',...c,duration:1.25});
  }
  session.dispatch({op:'motion-clip',id:'dark',duration:1.25,tracks:{},propertyTracks:[
    {id:'hide',kind:'slot',target:'tab',channel:'attachment',keys:[[0,'tab'],[.5,null]]}
  ]});
  const before=structuredClone(model),{data,report}=write(model);
  assert.equal(report.tailHolds,3);
  const {ripple,sweep,dark}=data.animations;
  const deform=ripple.attachments.default.sleeve.band.deform,order=sweep.drawOrder;
  assert.ok(deform.at(-1).vertices.length&&order.at(-1).offsets.length);
  assert.notEqual(deform.at(-1).vertices,deform.at(-2).vertices);
  for(const keys of [deform,order,dark.slots.tab.attachment])assert.deepEqual(keys.at(-1),{...keys.at(-2),time:1.25});
  assert.equal(dark.slots.tab.attachment.at(-1).name,null);
  assert.deepEqual(model,before);
  const back=openSleeve(json(data),false).model;
  assert.equal(write(back).report.tailHolds,undefined);
});

test('片尾停留 · 原物理曲线可能共享数组，不能把新键写入工程，也不重复复位',()=>{
  const source=JSON.parse(readFileSync(new URL('./test_interop_physics.json',import.meta.url)));
  for(const reset of [false,true]){
    const keys=reset?[{time:.5}]:[{time:0,value:0,curve:[.16,1,.33,2]},{time:.5,value:3}];
    const channel=reset?'reset':'wind';
    source.animations={take:{physics:{'':{[channel]:keys}}}};
    const {model,session}=open(source);
    session.dispatch({op:'motion-settings',duration:1.25});
    const before=structuredClone(model),{data,report}=write(model);
    assert.deepEqual(model,before);
    const result=json(data.animations.take.physics[''][channel]);
    if(reset){
      assert.deepEqual(result,keys);
      assert.ok(report.losses.some(s=>s.includes('不能保留动作')));
    }else{
      assert.deepEqual(result,[...keys,{time:1.25,value:3}]);
      assert.equal(report.tailHolds,1);
    }
  }
});

test('片尾停留 · 未合入的动作层不假定静止，不可分辨的短尾和纯事件直轨明确提示',async t=>{
  const {model,session}=tailScene();
  session.dispatch({op:'motion-layer',id:'turn',clip:'held'});
  const raw=write(model);
  assert.equal(raw.data.animations.take.bones.root.rotate.at(-1).time,.5);
  assert.ok(raw.report.losses.some(s=>s.includes('请按需合入主轴图层')));
  session.dispatch({op:'undo'});
  session.dispatch({op:'motion-clip',id:'short',duration:.500000001,tracks:{},propertyTracks:[structuredClone(turn)]});
  assert.ok(write(model).report.losses.some(s=>s.includes('单精度时钟重合')));
  session.dispatch({op:'undo'});
  session.dispatch({op:'motion-clip',id:'mark',duration:1.25,tracks:{},events:[structuredClone(hit)]});
  const {report,data}=write(model);
  assert.equal(report.losses.length,1);
  assert.match(report.losses[0],/mark.*片尾/);
  assert.deepEqual(data.animations.mark,{events:[{time:.25,name:'hit',int:7}]});
  const dir=mkdtempSync(join(tmpdir(),'tail-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const src=join(dir,'source.json'),out=join(dir,'show.spine.json'),strict='{"requireClean":true}';
  writeFileSync(src,JSON.stringify(model));
  const preview=await assetCommand(['plan-export',src,'spine',strict,'issues','片尾']);
  assert.equal(preview.ready,false);
  assert.match(preview.rows[0].issue,/mark/);
  await assert.rejects(()=>assetCommand(['export',src,'spine',out,strict]),e=>e.at==='asset.options.requireClean');
  assert.ok(!existsSync(out));
});

test('片尾停留 · 外部零时姿势不凭空变一秒，首帧改值、增加非零键和调整时长优先',()=>{
  const {model,session}=open(stillPose);
  const initial=write(json(model));
  assert.equal(model.animation.duration,1);
  assert.deepEqual(clips(initial.data).map(r=>r.duration),[0,0]);
  assert.deepEqual(initial.report.losses,[]);
  const keys=()=>write(model).data.animations.take.bones.root.rotate;
  const put={op:'motion-key',name:'Spine.root.angle',time:0,value:12};
  session.dispatch(put);
  assert.deepEqual(keys(),[{time:0,value:-12}]);
  session.dispatch({...put,time:.35,value:15});
  assert.deepEqual(keys().map(k=>[k.time,k.value]),[[0,-12],[.35,-15],[1,-15]]);
  session.dispatch({op:'undo'});
  session.dispatch({op:'motion-settings',duration:2});
  assert.deepEqual(keys().map(k=>k.time),[0,2]);
});
