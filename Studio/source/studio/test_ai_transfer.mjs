import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {prepareEdit} from './ai-task.mjs';
import {strike} from './example-strike.mjs';
import {courierModel,practiceRequest} from './examples/ai-transfer-demo.mjs';
import {topologyId} from './deform-track.mjs';

function transfer(source,extra={}){
  return {transfer:{...practiceRequest.transfer,from:source,...extra}};
}

// The old sleeve's first-row horizontal bulge is constant down each column.
// Move the mirrored material point through those known five intervals.
function horizontal(points,x){
  const t=(x-149)*5/81,i=Math.floor(t),u=t-i;
  return points[i][0]*(1-u)+points[i+1][0]*u;
}

function oracle(old,next){
  const players=[old,next].map(m=>createInstance(loadModel(m),{physicsClock:'timeline'}));
  const skin=next.rig.skins.find(s=>s.id==='red-cuff');
  let peak=0,deform=0,checks=0;
  for(let i=0;i<=240;i++){
    const [source,dest]=players.map(r=>r.seek(i/240).modeling);
    const [a,b,c,d]=source.bones.arm,[w,h]=source.bones.wrist;
    const x=231-62*a+c-99*w,y=167+source.bones.hip[5]-182+62*b-d+99*h;
    const m=dest.bones.handle;
    peak=Math.max(peak,Math.hypot(x-m[4]-99*m[0],y-m[5]-99*m[1]));
    const before=source.properties.deforms.sleeve,after=dest.properties.deforms['red-cuff'];
    assert.equal(Boolean(before),Boolean(after));
    if(before)for(const [j,[u]] of skin.mesh.vertices.entries()){
      const original=151+(249-u)*77/98;
      deform=Math.max(deform,Math.abs(horizontal(before,original)*(-98/77)-after[j][0]));checks++;
    }
  }
  players.forEach(actor=>actor.dispose());
  assert.ok(peak<1e-9&&deform<1e-9&&checks===8145,JSON.stringify({peak,deform,checks}));
}

test('AI 迁移 · 24 点右臂到 45 点左臂，保留原画、动作外控制与目标网格，逐时刻核对提灯和袖口',()=>{
  const source=strike(),s=documentSession(courierModel()),old=structuredClone(source),before=structuredClone(s.model);
  const {command,result}=prepareEdit(s,transfer(source)),summary=result.transfer;
  assert.deepEqual(s.model,before);assert.deepEqual(source,old);
  assert.deepEqual(summary.bindings,[{from:'sleeve',to:'mitt',mode:'rebind',points:[24,45]}]);
  assert.equal(summary.omitted,7);assert.equal(summary.skipped,0);
  assert.equal(summary.check.unresolved,0);assert.equal(command.commands.length,8);
  s.dispatch(command);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model))),dst=reopened.model;
  const saved=structuredClone(dst);
  const previous=before.rig.skins.at(-1),changed=dst.rig.skins.at(-1);
  assert.deepEqual(previous.mesh,changed.mesh);assert.deepEqual(previous.foldGuard,changed.foldGuard);
  assert.deepEqual(dst.source,before.source);
  for(const key of ['bones','parameters','constraints','attachments'])assert.deepEqual(dst.rig[key],before.rig[key]);
  assert.deepEqual(dst.animation.tracks,before.animation.tracks);
  const [clip]=dst.animation.clips;
  assert.equal(clip.propertyTracks.length,5);
  assert.equal(clip.propertyTracks.find(t=>t.kind==='deform').topology,topologyId(changed));
  assert.deepEqual(clip.events.map(e=>e.payload.point),['compass']);
  oracle(source,dst);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(dst.rig,before.rig);assert.deepEqual(dst.animation,before.animation);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(dst.rig,saved.rig);assert.deepEqual(dst.animation,saved.animation);
});

test('AI 迁移 · 映射缺失、合并控制、外投超差和权重锁不会改写目标',()=>{
  const source=strike(),s=documentSession(courierModel()),before=structuredClone(s.model);
  const trial=opts=>prepareEdit(s,transfer(source,opts));
  assert.throws(()=>trial({parts:{sleeve:'lost'}}),e=>e.at==='transfer.parts.sleeve'&&e.hint.includes('mitt'));
  assert.throws(()=>trial({attachments:{}}),e=>e.at==='transfer.attachments.blade'&&e.hint.includes('compass'));
  assert.throws(()=>trial({parts:{sleeve:'mitt',sword:'mitt'}}),/映射重合/);
  assert.throws(()=>trial({bones:{hip:'pilot',torso:'shell',arm:'reach',wrist:'reach'}}),
    e=>e.at==='transfer.bones.wrist'&&e.message.includes('映射重合')&&e.hint.includes('独立'));
  assert.throws(()=>trial({bounds:{sleeve:[151,127,98,52]}}),/bounds.sleeve/);
  assert.throws(()=>trial({sourceBounds:{mitt:[151,127,98,52]}}),/sourceBounds.mitt/);
  assert.throws(()=>trial({motion:['main','main']}),/重复动作/);
  assert.throws(()=>trial({bounds:{mitt:[155,134,42,26]}}),/39 点在原网格外/);
  const bounds={mitt:[154,127,95,52]};
  assert.throws(()=>trial({bounds,maxDistance:.4}),/5 点在原网格外/);
  const [accepted]=trial({bounds,maxDistance:.44}).result.transfer.bindings;
  assert.equal(accepted.outside,5);assert.ok(Math.abs(accepted.distance-.4315789)<1e-6);
  assert.throws(()=>trial({motion:'unknown'}),/来源没有动作/);
  assert.deepEqual(s.model,before);
  s.dispatch({op:'skin.lock',id:'red-cuff',bone:'reach',vertices:[0],locked:true});
  const locked=structuredClone(s.model);
  assert.throws(()=>trial({}),/解锁/);
  const {draft,result}=trial({allowPartial:true});
  assert.ok(result.transfer.skipped>=2&&result.transfer.first[0].includes('解锁'));
  assert.deepEqual(draft.model.rig.skins,locked.rig.skins);
  const keep=trial({rebind:false});
  assert.equal(keep.result.transfer.bindings[0].mode,'keep');
  assert.deepEqual(keep.draft.model.rig.skins,locked.rig.skins);
  assert.deepEqual(s.model,locked);
});

test('AI 迁移 · 整批新增动作删除接管层或引入翻面时按最后一次编辑拒绝',()=>{
  const s=documentSession(courierModel()),request=transfer(strike());
  const trial=ops=>prepareEdit(s,{...request,ops});
  assert.throws(()=>trial([{op:'motion-layer-remove',id:'take-copy-main'}]),/移除了迁移图层/);
  const skin=s.model.rig.skins.at(-1);
  skin.foldGuard.pins=skin.mesh.vertices.map((_,i)=>i);
  const values=skin.mesh.vertices.map(([x])=>[400-2*x,0]);
  const deform={op:'property-set',clip:'copy-main',id:'cuff',value:{kind:'deform',target:skin.id,channel:'offsets',keys:[[.5,values]]}};
  assert.throws(()=>trial([deform]),e=>e.at==='transfer.check'&&e.message.includes('mitt'));
  const repaired=trial([deform,{...deform,value:{...deform.value,keys:[[.5,values.map(()=>[0,0])]]}}]);
  assert.equal(repaired.result.transfer.check.unresolved,0);
  assert.equal(s.model.history.cursor,0);
});

test('AI 迁移 · 多片段必须选定播放对象，后续导入不能替换已有播放层',()=>{
  const source=strike(),s=documentSession(courierModel());
  const arm=source.animation.propertyTracks.find(t=>t.target==='arm');
  source.animation.clips=[{id:'poke',duration:1,tracks:{},propertyTracks:[structuredClone(arm)]}];
  const trial=opts=>prepareEdit(s,transfer(source,{motion:['main','poke'],...opts}));
  assert.throws(()=>trial({play:true}),/play.clip/);
  const {command,result}=trial({play:{clip:'copy-poke',id:'flick'}});
  assert.deepEqual(result.transfer.ids,['copy-main','copy-poke']);
  s.dispatch(command);
  assert.equal(s.model.animation.layers.at(-1).clip,'copy-poke');
  assert.throws(()=>trial({prefix:'other-',play:{clip:'other-main',id:'flick'}}),/已有图层/);
});
