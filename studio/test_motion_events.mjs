import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {documentSession} from './model.mjs';
import {motionEventsBetween,motionEventCursor,firstEventTime} from './motion-events.mjs';

function fixture() {
  const m=JSON.parse(fs.readFileSync(new URL('./examples/mouse-head.svgrig.json',import.meta.url),'utf8'));
  m.animation={duration:2,tracks:{}};const session=documentSession(m);
  const cmd=command=>session.dispatch(command);
  return {m,cmd,session,query:(a,b,opts)=>motionEventsBetween(m,a,b,opts)};
}
const ids=arr=>arr.map(e=>e.id);
function addClip(cmd,layer={}) {
  cmd({op:'motion-clip',id:'pose',duration:1});
  for(const [id,time] of [['entry',0],['mid',.25],['end',1]])cmd({op:'motion-event',clip:'pose',id,time});
  cmd({op:'motion-layer',id:'placed',clip:'pose',loop:true,...layer});
}

test('one cursor delivers all events across skipped frames; a seek or a reopened cursor has no backlog',()=>{
  const {m,cmd,query}=fixture();
  for(const [id,time] of [['begin',0],['blink',.3],['lift',.8],['finish',2]])cmd({op:'motion-event',id,time});
  const cursor=motionEventCursor(m,0);
  assert.deepEqual(ids(cursor.advance(0)),['begin']);assert.deepEqual(cursor.advance(0),[]);
  assert.deepEqual(ids(cursor.advance(.9)),['blink','lift']);
  assert.deepEqual(ids(cursor.advance(2)),['finish','begin']);assert.deepEqual(ids(cursor.advance(2.31)),['blink']);
  assert.deepEqual(ids(motionEventCursor(m,.8).advance(.9)),[]);
  const resumed=motionEventCursor(m,.8);assert.deepEqual(resumed.advance(.796),[]);assert.deepEqual(resumed.advance(.813),[]);
  assert.deepEqual(ids(motionEventCursor(m,0,{includeStart:false}).advance(.4)),['blink']);
  assert.deepEqual(ids(query(.8,.3)),['blink']);assert.deepEqual(ids(query(.8,.3,{includeStart:true})),['lift','blink']);
  assert.deepEqual(ids(query(0,0,{includeStart:true})),['begin']);
  cmd({op:'motion-settings',loop:false});
  assert.deepEqual(ids(query(1.9,25)),['finish']);assert.deepEqual(query(3,25),[]);
});

test('looping clip has one entrance and one exit, and separate outgoing/incoming keys on internal seams',()=>{
  const {cmd,query}=fixture();cmd({op:'motion-settings',loop:false});addClip(cmd);
  assert.deepEqual(ids(query(0,2,{includeStart:true})),['entry','mid','end','entry','mid','end']);
  assert.deepEqual(ids(query(2,0,{includeStart:true})),['end','mid','entry','end','mid','entry']);
  cmd({op:'motion-layer',id:'placed',offset:1,rate:-1});
  const reverse=query(0,2,{includeStart:true});
  assert.deepEqual(ids(reverse),['end','mid','entry','end','mid','entry']);
  assert.deepEqual(reverse.map(e=>e.elapsed),[0,.75,1,1,1.75,2]);assert.ok(reverse.every(e=>e.direction===-1));
  assert.equal(firstEventTime({animation:{duration:2,clips:[{id:'cue',duration:1,events:[{id:'e',time:0}]}],layers:[
    {id:'place',clip:'cue',start:.2,end:1.2,offset:1,rate:-1,enabled:true,weight:1,fadeIn:0,fadeOut:0}]}},'cue','e'),1.2);
  cmd({op:'motion-layer',id:'placed',offset:.4,rate:2,loop:false,start:.2,end:1.8});
  const clamped=query(0,2);assert.deepEqual(ids(clamped),['end']);assert.equal(clamped[0].elapsed,.5);
});

test('split-frame queries concatenate to the same list with a fractional repeat and simultaneous master markers',()=>{
  const {cmd,query}=fixture();cmd({op:'motion-clip',id:'tap',duration:.3});cmd({op:'motion-event',clip:'tap',id:'cut',time:.1});
  cmd({op:'motion-layer',id:'fast',clip:'tap',loop:true,rate:3,offset:.1});
  cmd({op:'motion-event',id:'axis',time:.3});
  const whole=query(0,4.01,{includeStart:true});let old=0,split=[];
  for(let i=1;i<=401;i++){const t=i/100;split.push(...query(old,t,{includeStart:i===1}));old=t;}
  assert.deepEqual(split,whole);assert.deepEqual(ids(query(.299,.301)),['axis','cut']);
  assert.deepEqual(ids(query(4.01,0,{includeStart:true})),ids(whole).reverse());
});

test('enabled layer, effective crossfade weight and authored layer order control independent events',()=>{
  const {cmd,query}=fixture();cmd({op:'motion-settings',loop:false});addClip(cmd,{fadeIn:.5,fadeOut:.5,eventMinWeight:.5});
  cmd({op:'motion-layer',id:'other',clip:'pose',loop:false});
  const atQuarter=query(.2,.25);
  assert.deepEqual(atQuarter.map(e=>e.layer),['placed','other']);assert.deepEqual(query(0,0,{includeStart:true}).map(e=>e.layer),['other']);
  cmd({op:'motion-layer-move',id:'other',to:0});assert.deepEqual(query(.2,.25).map(e=>e.layer),['other','placed']);
  cmd({op:'motion-layer',id:'other',weight:0});cmd({op:'motion-layer',id:'placed',enabled:false});assert.deepEqual(query(0,2),[]);
});

test('mutation, preview, failure rollback, undo, redo and save/reopen preserve event ownership and JSON payload',()=>{
  const {m,cmd,session,query}=fixture();addClip(cmd);const command={op:'motion-event',clip:'pose',id:'touch',name:'碰到发梢',time:.375,payload:{tip:['left',2],gain:.4}};
  const preview=session.preview(command);assert.equal(preview.model.animation.clips[0].events.length,4);assert.equal(m.animation.clips[0].events.length,3);
  cmd(command);let known=query(.3,.4)[0];known.payload.tip[0]='mutated';assert.equal(query(.3,.4)[0].payload.tip[0],'left');
  cmd({op:'motion-event',clip:'pose',id:'touch',time:.5});assert.deepEqual(query(.3,.4),[]);
  cmd({op:'undo'});assert.equal(query(.3,.4)[0].name,'碰到发梢');cmd({op:'redo'});
  const saved=JSON.parse(JSON.stringify(m)), reopened=documentSession(saved);
  assert.deepEqual(motionEventsBetween(reopened.model,.4,.6),query(.4,.6));
  cmd({op:'motion-event-remove',clip:'pose',id:'touch'});assert.deepEqual(query(.4,.6),[]);cmd({op:'undo'});
  const revision=m.revision;
  assert.throws(()=>cmd({op:'batch',commands:[{op:'motion-event',id:'late',time:1.8},{op:'motion-settings',duration:1}]}));
  assert.equal(m.revision,revision);assert.equal(m.animation.events,undefined);
  assert.throws(()=>cmd({op:'motion-event',id:'bad',time:-1}));
  assert.throws(()=>cmd({op:'motion-event',id:'bad',time:0,payload:Infinity}));
  assert.throws(()=>cmd({op:'motion-clip',id:'pose',duration:.2}));
  assert.throws(()=>cmd({op:'motion-layer',id:'placed',eventMinWeight:2}));
});

test('large elapsed values query only intersected cycles and report oversized results explicitly',()=>{
  const {cmd,query}=fixture();addClip(cmd,{start:.1,end:.4,rate:2,offset:.0});
  assert.deepEqual(ids(query(200000.1,200000.3)),['mid']);
  assert.throws(()=>query(0,1e8),/按较短时间段/);
  cmd({op:'motion-layer',id:'placed',weight:0});assert.deepEqual(query(0,1e8),[]);
});
