import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {readEventKeys} from './interop-spine-events.mjs';
import {queryAsset} from './interop-asset-query.mjs';
import {prepareImport} from './interop.mjs';
import {motionEventsBetween} from './motion-events.mjs';
import {importSequence} from './test_interop_sequence_fixture.mjs';
import {pulseFixture,pulseScene} from './test_interop_slot_fixture.mjs';
function tiny(){
 const m=blankProject('relay',96,64);m.rig.bones=[{id:'base',x:0,y:0,angle:0,length:8,parent:null}];m.animation.duration=1;m.animation.loop=false;
 return {m,s:documentSession(m)};
}
function markers(times,payload=undefined){
 const {m,s}=tiny();s.dispatch({op:'batch',commands:times.map((time,i)=>({op:'motion-event',id:'SpineEvent.'+i+'.hit',time,name:'hit',payload:payload??{int:i}}))});return m;
}
const bake=(m,extra={})=>exportMixedSpine(m,{animation:'take',bake:{events:true,...extra}});

test('Spine 事件 · 独立事件轨不补假事件，缺少真实尾键拒写，支持原样直轨无损通过',()=>{
  const {data,report}=bake(markers([.5,1]));
  assert.deepEqual(report.losses,[]);
  assert.deepEqual(data.animations.take,{events:[{time:.5,name:'hit',int:0},{time:1,name:'hit',int:1}]});
  for(const loop of [false,true]){
    const art=blankProject('relay',96,64);art.animation.loop=loop;
    documentSession(art).dispatch(prepareImport(art,'spine-4.2',data,{animation:'take'}).command);
    assert.equal(art.animation.loop,loop);
    assert.equal(motionEventsBetween(art,0,2,{includeStart:true}).length,loop?4:2);
  }
  assert.throws(()=>bake(markers([.5])),e=>e.at==='asset.options.bake.events'&&e.hint.includes('片尾'));
  assert.throws(()=>bake(tiny().m),/没有可触发/);
  assert.throws(()=>bake(markers([1]),{events:['hit']}),/events 请指定/);
  assert.throws(()=>bake(markers([1]),{fps:20}),/仅作用于修形/);
  assert.throws(()=>bake(markers([1]),{snapSteps:1}),/snapSteps/);
});

test('Spine 事件 · 有效同刻维持输入顺序，实际相隔的事件不能取整合并',()=>{
  const source=markers([.3,.1+.2,.7,1]);
  assert.throws(()=>bake(source),e=>e.at==='asset.options.bake.snapSteps');
  const {data,report}=bake(source,{snapSteps:true});
  const {eventCoincident,eventSnapped,eventEarlier,eventMaxShift}=report.bake;
  assert.deepEqual([eventCoincident,eventSnapped,eventEarlier],[1,3,1]);
  assert.equal(eventMaxShift,Math.fround(.3)-.3);
  assert.deepEqual(data.animations.take.events.map(e=>e.time),[.3,.3,.7,1].map(Math.fround));
  assert.deepEqual(data.animations.take.events.map(e=>e.int),[0,1,2,3]);
  assert.ok(report.losses.some(s=>s.includes('对齐 3 次事件')));
  assert.throws(()=>bake(markers([.300000001,.300000003,1]),{snapSteps:true}),e=>e.at==='asset.options.bake.events'&&e.message.includes('合并'));
});

test('Spine 事件 · 不能与另一个槽位和绘序抢同一时刻，严格检查修形脉冲前后',()=>{
  const {model,session}=pulseScene();
  session.dispatch({op:'motion-event',id:'cue',time:.25});
  assert.throws(()=>bake(model,{slots:['badge'],snapSteps:true}),/事件「cue」/);
  session.dispatch({op:'motion-event',id:'cue',time:.187499999});
  assert.throws(()=>bake(model,{orders:true,snapSteps:true}),/事件「cue」/);
  const item=importSequence(pulseFixture());
  const {timePrecision,keys,...row}=item.model.animation.clips[0].propertyTracks.find(r=>r.kind==='deform');
  item.session.dispatch({op:'motion-settings',duration:1,loop:false});
  item.session.dispatch({op:'property-set',id:'flash',value:{...row,keys:[[0,keys[0][1],'step'],[.300000003,keys[1][1]]]}});
  const trial=time=>{
    item.session.dispatch({op:'motion-event',id:'hit',time});
    return bake(item.model,{deforms:true,snapSteps:true});
  };
  assert.throws(()=>trial(.300000001),e=>e.at==='asset.options.bake.events'&&e.message.includes('切换时的修形'));
  assert.throws(()=>trial(.300000005),e=>e.at==='asset.options.bake.events'&&e.message.includes('切换前的修形'));
  assert.equal(trial(.300000003).report.bake.switchMaxError,0);
});

test('Spine 事件 · 仅选事件仍保护原有主轴换装参数、直接槽位键和绘序键',()=>{
  const time=.300000003;
  for(const kind of ['parameter','slot','order']){
    const {model,session}=pulseScene();
    session.dispatch({op:'motion-layer',id:'spark',enabled:false});
    session.dispatch({op:'motion-event',id:'near',time:.300000001});
    if(kind==='parameter')session.dispatch({op:'track',name:'SpineSlot.sleeve',keys:[[0,0,'step'],[time,1]]});
    else{
      const order=model.animation.clips.find(c=>c.id==='SpineClip.flip').propertyTracks.find(r=>r.kind==='order');
      const value=kind==='slot'?{kind,target:'sleeve',channel:'attachment',keys:[[time,'other']]}:
        {kind,target:order.target,channel:'sequence',keys:[[time,order.keys[0][1]]]};
      session.dispatch({op:'property-set',id:'swap',value});
    }
    const run=()=>bake(model,{snapSteps:true});
    assert.throws(run,e=>e.at==='asset.options.bake.events'&&e.message.includes('保留的主轴键'));
    session.dispatch({op:'motion-event',id:'near',time:kind==='parameter'?Math.fround(time):time});
    assert.equal(run().report.bake.eventKeys,2);
  }
});

test('Spine 事件 · 音频路径冲突与未映射载荷明确列出',()=>{
  const m=markers([.25,1],{audio:'a.wav',volume:.5,custom:{color:'navy'}});
  m.animation.events[1].payload={audio:'b.wav',int:2**36};
  const {report}=bake(m);
  for(const message of ['未映射事件字段 custom','未映射事件字段 int','逐键音频路径'])
    assert.ok(report.losses.some(s=>s.includes(message)),message);
  m.animation.events[1].payload={int:1};
  assert.ok(bake(m).report.losses.some(s=>s.includes('也将触发同名事件定义的声音')));
  const data={events:{click:{int:7,string:'button',float:1.25,audio:'switch.wav',balance:.5,volume:.75}},
    animations:{test:{events:[{name:'click',time:1},{name:'missing',string:'raw'}]}}};
  const {rows}=queryAsset('cue.spine.json',{format:'spine-4.2',data},['events']);
  assert.deepEqual(rows[0],{clip:'test',name:'click',time:1,value:'button',int:7,float:1.25,audio:'switch.wav',volume:1,balance:0});
  assert.equal(rows[1].value,'raw');
  const losses=[];
  assert.deepEqual(readEventKeys('test',[data.animations.test.events[1]],new Map(),losses),[]);
  assert.match(losses[0],/缺少事件定义/);
});

test('Spine 事件 · 先按索引算出实际触发，再检查次数及循环载荷字节',()=>{
  function repeat(duration,payload){
    const {m,s}=tiny();
    s.dispatch({op:'motion-settings',duration});
    s.dispatch({op:'motion-clip',id:'tap',duration:1,tracks:{},events:[{id:'fx',name:'hit',time:1,payload}]});
    s.dispatch({op:'motion-layer',id:'lead',clip:'tap',loop:true});
    return bake(m);
  }
  const {data,report}=repeat(8192,{int:7,string:'cue'});
  assert.equal(report.bake.eventKeys,8192);
  assert.equal(report.bake.eventLayers,1);
  assert.ok(report.losses.length<4);
  const art=blankProject('relay',96,64),session=documentSession(art);
  session.dispatch(prepareImport(art,'spine-4.2',data,{animation:'take'}).command);
  const hits=motionEventsBetween(art,0,8192,{includeStart:true});
  assert.equal(hits.length,8192);
  assert.ok(hits.every((e,i)=>e.at===i+1&&e.payload.int===7));
  assert.throws(()=>repeat(10001,{}),e=>e.at==='asset.options.bake.events'&&e.message.includes('10000'));
  assert.throws(()=>repeat(8192,{string:'x'.repeat(16384)}),e=>e.at==='asset.options.bake.events'&&e.message.includes('载荷'));
});
