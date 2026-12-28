import test from 'node:test';
import assert from 'node:assert/strict';
import {pulseFixture,pulseScene,openPulse,slotFrame} from './test_interop_slot_fixture.mjs';
import {importSequence} from './test_interop_sequence_fixture.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {queryAsset} from './interop-asset-query.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';

const p='SpineSlot.sleeve';
const bake=(model,slots=true,more={})=>exportMixedSpine(model,{animation:'take',bake:{slots,snapSteps:true,...more}});
function plain(){
  const item=importSequence(pulseFixture());
  item.session.dispatch({op:'motion-settings',duration:2,loop:false});
  return item;
}
function native(scene,options){
  const badge=scene.model.rig.slots.find(s=>s.id==='badge');
  const sequence={frames:['red','mint','sky'],mode:'loop',fps:24,index:1,...options};
  scene.session.dispatch({op:'slot.set',value:{...badge,sequence}});
}

test('Spine 附件 · 24/30 帧名义换帧点不晚一帧，原始播放时钟的提前量保留在损失报告',()=>{
  for(const fps of [24,30])for(const mode of ['loop','once','pingpong'])for(const reverse of [false,true]){
    const scene=plain(),{model}=scene;
    native(scene,{mode,fps,reverse});
    assert.throws(()=>bake(model,['badge'],{snapSteps:false}),e=>e.at==='asset.options.bake.snapSteps');
    const {data,report}=bake(model,['badge']);
    const before=slotFrame(model),after=slotFrame(openPulse(data).model);
    for(let i=0;i<=2*fps*4;i++){
      const t=i/(fps*4);
      assert.equal(after(t).badge,before(t).badge,mode+' '+fps+' 帧 @ '+t);
    }
    const {slotEarlier,slotSnapped,slotSourceTime,slotSnappedTime,slotMaxShift}=report.bake;
    assert.ok(slotEarlier>0&&slotEarlier<=slotSnapped&&slotMaxShift<1.2e-7);
    assert.equal(slotMaxShift,Math.abs(slotSourceTime-slotSnappedTime));
    let early=0;
    for(const k of data.animations.take.slots.badge.attachment)if(k.time>0&&k.time<2){
      const a=neighbor32(k.time,-1),b=neighbor32(k.time,1);
      assert.equal(after(a).badge,before(a).badge);
      assert.equal(after(b).badge,before(b).badge);
      if(after(k.time).badge!==before(k.time).badge)early++;
    }
    assert.equal(early,slotEarlier);
  }
});

function compareSleeve(model){
  const {data}=bake(model,['sleeve']),before=slotFrame(model),after=slotFrame(openPulse(data).model);
  const keys=data.animations.take.slots.sleeve.attachment;
  const times=new Set(Array.from({length:481},(_,i)=>Math.fround(i/240)));
  for(const {time} of keys)if(time>0&&time<2)
    for(const t of [neighbor32(time,-1),time,neighbor32(time,1)])times.add(t);
  for(const t of times)assert.equal(after(t).sleeve,before(t).sleeve,'主轴 '+t);
  return keys.map(k=>k.name);
}

test('Spine 附件 · 单调参数穿过多个换装阈值，中途重复的附件不吞其他状态',()=>{
  for(const curve of ['linear','smooth',[.25,.3,.7,.9]]){
    const {model,session}=plain(),slot=model.rig.slots.find(s=>s.id==='sleeve');
    const stops=slot.stops.map((s,i)=>i===4?{...s,choice:slot.active}:s);
    session.dispatch({op:'slot.set',value:{...slot,stops}});
    session.dispatch({op:'track',name:p,keys:[[0,0,curve],[1,4.5,curve],[2,0]]});
    const keys=compareSleeve(model);
    assert.deepEqual(keys.slice(0,5),['band','other','band02','band04','band']);
  }
});

test('Spine 附件 · 数字档位的线性或正弦淡变逐档穿越，反向循环的原生序列也保留换帧',()=>{
  for(const fadeCurve of ['linear','sine']){
    const {model,session}=plain();
    session.dispatch({op:'motion-clip',id:'lift',duration:1,tracks:{[p]:[[0,4.5,'step']]}});
    session.dispatch({op:'motion-layer',id:'tone',clip:'lift',fadeIn:.5,fadeOut:.5,fadeCurve});
    assert.equal(compareSleeve(model)[4],'band05');
    session.dispatch({op:'motion-layer',id:'tone',enabled:false});
    session.dispatch({op:'motion-layer',id:'back',clip:'SpineClip.loop',offset:1.125,rate:-1,loop:true});
    assert.ok(compareSleeve(model).length>8);
  }
});

test('Spine 附件 · 一个档位联动袖套和徽章，查询与按槽回写不丢第二个绑定',()=>{
  const {model,session}=plain(),badge=model.rig.slots.find(s=>s.id==='badge');
  const stops=[{at:0,choice:'red'},{at:2,choice:'sky'},{at:4,choice:'mint'}];
  session.dispatch({op:'slot.set',value:{...badge,parameter:p,stops}});
  session.dispatch({op:'motion-layer',id:'spark',clip:'SpineClip.loop'});
  const rows=queryAsset('pulse.json',{format:'studio',data:model},['sequences','loop']).rows;
  assert.deepEqual(rows.map(r=>r.slot),['sleeve','badge']);
  assert.equal(rows[0].attachmentKeys,rows[1].attachmentKeys);
  const missing=out=>out.report.losses.some(s=>s.includes('层 spark')&&s.includes(p));
  assert.equal(missing(bake(model,['sleeve'])),true);
  const out=bake(model);
  assert.equal(missing(out),false);
  const before=slotFrame(model),after=slotFrame(openPulse(out.data).model);
  for(let i=0;i<=240;i++)assert.deepEqual(after(i/120),before(i/120));
});

test('Spine 附件 · 改名的槽位参数也驱动 IK 时，只确认附件结果，不误报 IK 已合入',()=>{
  const {model,session}=pulseScene(2.5),name='袖贴';
  session.dispatch({op:'param.group',id:'look',members:[p]});
  session.dispatch({op:'param.rename',map:{[p]:name}});
  const view=()=>bake(model,['sleeve']);
  const shared=result=>result.report.losses.some(s=>s.includes('层 spark')&&s.includes('参数 '+name));
  assert.equal(shared(view()),false);
  session.dispatch({op:'constraint.set',value:{type:'ik',id:'aim',bones:[model.rig.bones.at(-1).id],
    target:[140,60],drivers:{x:[{parameter:name,gain:5}]}}});
  const output=view();
  assert.equal(shared(output),true);
  const before=slotFrame(model),after=slotFrame(openPulse(output.data).model);
  for(let i=0;i<=300;i++)assert.equal(after(i/120).sleeve,before(i/120).sleeve);
  session.dispatch({op:'undo'});
  assert.equal(shared(view()),false);
});

test('Spine 附件 · 换装内部名、驱动和反向折返曲线不能悄悄略过',()=>{
  const {model,session}=plain();
  const alternate=Object.keys(model.rig.slots.find(s=>s.id==='badge').choices).find(k=>k.includes('special'));
  session.dispatch({op:'property-set',id:'variant',value:{kind:'slot',target:'badge',channel:'attachment',keys:[[0,alternate]]}});
  assert.throws(()=>bake(model,['badge']),e=>e.at==='asset.options.bake.slots'&&e.message.includes(alternate));
  session.dispatch({op:'track',name:p,keys:[[0,0,[.1,2,.9,-1]],[2,3]]});
  assert.throws(()=>bake(model,['sleeve']),/折返/);
  session.dispatch({op:'track',name:p,keys:[[0,0,'linear'],[2,3]]});
  session.dispatch({op:'motion-layer',id:'fade',clip:'SpineClip.loop',fadeIn:.2});
  assert.throws(()=>bake(model,['sleeve']),/多项同时连续变化/);
  model.rig.sliders=[{id:'slide',clip:'SpineClip.loop',range:[0,1],value:.25}];
  assert.throws(()=>bake(model,['sleeve']),/滑块 slide/);
});

test('Spine 附件 · 单精度取整不合并两个槽、不跨绘序或事件，不丢短促闪帧',()=>{
  const {model,session}=pulseScene();
  const add=(target,keys)=>session.dispatch({op:'property-set',id:target,value:{kind:'slot',target,channel:'attachment',keys}});
  add('sleeve',[[.374999999,'other']]);
  assert.throws(()=>bake(model),/事件 hit/);
  add('sleeve',[[.187499999,'other']]);
  assert.throws(()=>bake(model,true,{orders:true}),/绘序/);
  add('sleeve',[[.300000001,'other'],[.300000002,null]]);
  assert.throws(()=>bake(model),/无法分离/);
  add('sleeve',[[.300000001,'other']]);
  add('badge',[[.300000002,'sky']]);
  assert.throws(()=>bake(model),/先后/);
  add('badge',[[.300000001,'sky']]);
  assert.ok(bake(model).report.bake.slotKeys>4);
  const end=plain();
  end.session.dispatch({op:'motion-settings',duration:.7});
  end.session.dispatch({op:'property-set',id:'last',value:{kind:'slot',target:'badge',channel:'attachment',keys:[[.7,'sky']]}});
  assert.throws(()=>bake(end.model,['badge']),/超出主轴末帧/);
  const dense=plain();
  native(dense,{fps:1e8});
  assert.throws(()=>bake(dense.model,['badge']),/过多/);
});
