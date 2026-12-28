import assert from 'node:assert/strict';
import test from 'node:test';
import {documentSession} from './model.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {planContact,queryContact} from './ai-contact.mjs';
import {shiftedDial,handContact} from './examples/ai-contact-demo.mjs';

const spec={...handContact,fps:1,fadeFrames:0};
const row=keys=>({kind:'slot',id:'blink',channel:'attachment',target:'mantle',keys});

function heldSocket(){
  const m=shiftedDial();
  m.rig.attachments.at(-1).when={slot:'mantle',choice:'short'};
  return m;
}

function reverseSwitch(m,keys){
  m.animation.clips=[{id:'switch',duration:1,tracks:{},propertyTracks:[row(keys)]}];
  m.animation.layers=[{id:'reverse',clip:'switch',enabled:true,mode:'override',weight:1,
    start:0,end:4,rate:-1,loop:true,offset:1,fadeIn:0,fadeOut:0}];
}

function refusedAt(m,expected){
  documentSession(m);
  const old=structuredClone(m);
  const actor=createInstance(loadModel(m));
  let time;
  assert.throws(()=>planContact(m,spec,()=>assert.fail('不能输出命令')),e=>{
    if(e.at!=='contact.target')return false;
    time=Number(e.message.match(/在 ([\d.e+-]+) 秒/)?.[1]);
    return Number.isFinite(time);
  });
  assert.ok(Math.abs(time-expected)<1e-7,String(time));
  assert.equal(actor.seek(time).modeling.attachments.socket.active,false);
  assert.equal(actor.seek(time-.0001).modeling.attachments.socket.active,true);
  actor.dispose();
  assert.deepEqual(m,old);
}

test('AI 接触 · 1 fps 仍识别循环倒放中一毫秒的槽位卸载，报告时刻可在播放器复现',()=>{
  const m=heldSocket();
  reverseSwitch(m,[[0,'short'],[.2345,'long'],[.2355,'short']]);
  refusedAt(m,.7645);
  assert.equal(queryContact(m,{...spec,from:.766,to:1.764}).peak,8.544004);
});

test('AI 接触 · 混合权重过半、静态换装与插槽序列不能误用隐藏挂点',()=>{
  const m=heldSocket();
  reverseSwitch(m,[[0,'long']]);
  m.animation.layers[0].fadeIn=1.825;
  refusedAt(m,.9125);
  const seq=heldSocket();
  seq.rig.slots[0].sequence={frames:['short','long','short','short'],fps:5};
  refusedAt(seq,1);
  const outfit=heldSocket();
  outfit.rig.outfitStack=['crimson'];
  documentSession(outfit);
  assert.throws(()=>queryContact(outfit,spec),e=>e.at==='contact.target'&&e.message.includes('mantle'));
});

test('AI 接触 · 支撑时刻可用，过渡期间已卸载也必须拒绝',()=>{
  const m=heldSocket();
  m.rig.attachments[0].when=m.rig.attachments.at(-1).when;
  delete m.rig.attachments.at(-1).when;
  m.animation.propertyTracks.push(row([[0,'short'],[.62,'long'],[.735,'short']]));
  documentSession(m);
  assert.equal(queryContact(m,spec).peak,8.544004);
  assert.throws(()=>planContact(m,handContact,()=>{}),e=>e.at==='contact.attachment'&&e.hint.includes('fadeFrames'));
});
