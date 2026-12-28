import assert from 'node:assert/strict';
import test from 'node:test';
import {boundaries} from './bake-grid.mjs';
import {exportFormat} from './interop.mjs';
import {pulseFixture,openPulse} from './test_interop_slot_fixture.mjs';
import {colorRow,slotTint} from './test_interop_tint_fixture.mjs';
import {importSequence} from './test_interop_sequence_fixture.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
function single(keys,layer={},channel='darkR'){
  const source=importSequence(pulseFixture()),{session}=source;
  session.dispatch({op:'batch',commands:[
    {op:'motion-settings',duration:1,loop:false},
    {op:'motion-clip',id:'tint',duration:1,tracks:{},propertyTracks:[colorRow('badge',channel,keys)]},
    {op:'motion-layer',id:'glow',clip:'tint',...layer}
  ]});
  return source;
}
const run=(model,extra={})=>exportMixedSpine(model,{animation:'take',bake:{slots:['badge'],snapSteps:true,...extra}});

test('Spine 色键时钟 · 仅指定槽位的色键进入边界，默认烘焙与直接写出均保持原义',()=>{
  const {model,session}=single([[0,0,'step'],[.375,1]],{},'alpha');
  const collect=options=>{
    const hits=[];
    boundaries(model,0,1,(t,cut)=>{if(cut)hits.push(t);},options);
    return hits;
  };
  const before=collect();
  assert.ok(!before.includes(.375));
  assert.deepEqual(collect({tints:new Set(['other'])}),before);
  assert.ok(collect({tints:new Set(['badge'])}).includes(.375));
  const {data,report}=run(model,{snapSteps:false}),keys=data.animations.take.slots.badge;
  assert.deepEqual(Object.keys(keys),['alpha']);
  assert.equal(report.bake.slotKeys,0);
  assert.equal(report.bake.alphaMaxError,0);
  assert.equal(report.bake.tintSnapped,0);
  assert.ok(!report.losses.some(s=>s.includes('sRGB')));
  assert.equal(data.slots.find(s=>s.name==='badge').dark,undefined);
  const master=colorRow('badge','lightG',[[0,.3],[1,.9]]);
  session.dispatch({op:'property-set',id:master.id,value:master});
  session.dispatch({op:'motion-layer',id:'glow',enabled:false});
  const direct=exportFormat(model,'spine-4.2',{animation:'take'}).data;
  const selected=run(model,{slots:true});
  assert.deepEqual(selected.data.animations.take.slots.badge,direct.animations.take.slots.badge);
  assert.equal(selected.report.bake.tintKeys,undefined);
});

test('Spine 色键时钟 · 原生反放局部锚点和仅存在于正反阶跃交界的一帧不可吞掉',()=>{
  for(const [keys,layer] of [
    [[[0,0,'step'],[.3,1],[1,0]],{rate:-1,offset:1}],
    [[[0,0,'step'],[.25,.5,'inverseStep'],[.5,1]],{}],
    [[[0,0,'inverseStep'],[.25,1]],{}]
  ]){
    const {model}=single(keys,layer);
    assert.throws(()=>run(model,{snapSteps:false}),e=>e.at==='asset.options.bake.snapSteps');
    const {data,report}=run(model),first=slotTint(model),second=slotTint(openPulse(data).model);
    assert.ok(report.bake.tintSnapped===1&&report.bake.tintMaxShift<1e-7);
    assert.ok(report.bake.tintRawError>.45&&report.bake.tintMaxError<1/255);
    for(const {time} of data.animations.take.slots.badge.rgb2)
      for(const t of [time,neighbor32(time,1)])if(t<=1)
        assert.ok(Math.abs(first(t,'badge').darkR-second(t,'badge').darkR)<=1/255,'锚点 '+t);
  }
});

test('Spine 色键时钟 · 同刻事件和暗端阶跃共用时钟，邻近但不同时的换装、事件、闪帧不能合并',()=>{
  const same=single([[0,0,'step'],[.7,1]]);
  same.session.dispatch({op:'motion-event',id:'cue',name:'flash',time:.7});
  const {data,report}=run(same.model,{events:true}),{take}=data.animations;
  assert.equal(report.bake.eventSnapped,1);
  assert.equal(report.bake.tintSnapped,1);
  assert.equal(report.bake.tintSnappedTime,take.events[0].time);
  const at=take.events[0].time,check=slotTint(openPulse(data).model);
  assert.equal(check(neighbor32(at,-1),'badge').darkR,0);
  assert.equal(check(at,'badge').darkR,1);
  const {model,session}=single([[0,0,'step'],[.300000001,1]]);
  session.dispatch({op:'motion-event',id:'cue',name:'flash',time:.300000003});
  assert.throws(()=>run(model,{events:true}),e=>e.at==='asset.options.bake.slots'&&e.message.includes('先后'));
  session.dispatch({op:'undo'});
  session.dispatch({op:'property-set',id:'swap',value:{kind:'slot',target:'badge',channel:'attachment',keys:[[.300000003,'mint']]}});
  assert.throws(()=>run(model),/先后/);
  const dense=single([[0,0,'step'],[.3,1,'step'],[.300000002,.5]]);
  assert.throws(()=>run(dense.model),/无法分离/);
});

test('Spine 色键时钟 · 只含混合色的槽位也要有导出区域，滑块和过密循环须说明修复办法',()=>{
  const {model}=single([[0,.1],[1,.75]]);
  const missing=structuredClone(model);
  missing.interop['spine-4.2'].regions=missing.interop['spine-4.2'].regions.filter(r=>r.slot!=='badge');
  assert.throws(()=>run(missing),e=>e.at==='asset.options.bake.slots'&&e.hint.includes('regions'));
  model.rig.sliders=[{id:'light',clip:'tint',range:[0,1],value:.25}];
  assert.throws(()=>run(model),e=>e.at==='asset.options.bake.slots'&&e.message.includes('滑块 light'));
  const dense=single([[0,0,'step'],[.5,1]],{rate:100000,loop:true});
  assert.throws(()=>run(dense.model),e=>e.at==='asset.options.bake.slots'&&e.message.includes('65534'));
});

test('Spine 色键时钟 · 同刻变形与变色可保留，先后差两纳秒时不能以整帧对齐掩盖十个单位误差',()=>{
  function flash(tint,deform){
    const {model,session}=single([[0,0,'step'],[tint,1]]);
    const clip=model.animation.clips.find(c=>c.id==='SpineClip.loop');
    const {timePrecision,keys,...row}=clip.propertyTracks.find(r=>r.kind==='deform');
    session.dispatch({op:'property-set',id:'flash',value:{...row,keys:[[0,keys[0][1],'step'],[deform,keys[1][1]]]}});
    return run(model,{deforms:true,tolerance:.0001});
  }
  const a=.300000001,b=.300000003;
  for(const [t,d,side] of [[a,b,'时'],[b,a,'前']]){
    assert.throws(()=>flash(t,d),e=>e.at==='asset.options.bake.slots'&&e.message.includes('切换'+side+'的修形')&&e.message.includes('误差 10'));
  }
  for(const t of [b,.7]){
    const {report}=flash(t,t);
    assert.equal(report.bake.switchChecks,2);
    assert.equal(report.bake.switchMaxError,0);
  }
});

test('Spine 色键时钟 · 多种速率、相位、正反阶跃与非单调贝塞尔经外部时钟逐点回读',t=>{
  const extended=process.argv.includes('--extended');
  const rates=extended?[.7,-.7,1,-1,2,-2,4.25,-4.25]:[.7,-1];
  const starts=extended?[0,.013]:[0],offsets=extended?[0,.125,.3,1]:[.3];
  const curves=['linear','smooth','step','inverseStep',[.12,1.6,.75,-.33]];
  const stats={attempts:0,accepted:0,refused:0,checks:0,snapped:0,peak:0};
  for(const start of starts)for(const rate of rates)for(const offset of offsets)for(const curve of curves){
    stats.attempts++;
    const layer={rate,start,offset,loop:true,fadeIn:.105,fadeOut:.075,fadeCurve:'sine'};
    const keys=[[0,.75,curve],[.125,.1,curve],[.375,.9,curve],[1,.25]];
    const {model}=single(keys,layer);
    let out;
    try{out=run(model);}
    catch(e){
      assert.equal(e.at,'asset.options.bake.slots');
      assert.match(e.message,/无法分离/);
      stats.refused++;
      continue;
    }
    const a=slotTint(model),b=slotTint(openPulse(out.data).model);
    const points=new Set(Array.from({length:241},(_,i)=>Math.fround(i/240)));
    for(const {time} of out.data.animations.take.slots.badge.rgb2)if(time>0&&time<1)
      for(const step of [-1,0,1])points.add(neighbor32(time,step));
    for(const at of points){
      const error=Math.abs(a(at,'badge').darkR-b(at,'badge').darkR);
      assert.ok(error<=1/255,'主轴 '+at+' 颜色误差 '+error);
      stats.peak=Math.max(stats.peak,error);
      stats.checks++;
    }
    stats.accepted++;stats.snapped+=out.report.bake.tintSnapped;
  }
  assert.ok(stats.refused>0&&stats.accepted>stats.attempts/2);
  t.diagnostic(JSON.stringify(stats));
});
