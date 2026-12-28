import test from 'node:test';
import assert from 'node:assert/strict';
import {slash} from './example-slash.mjs';
import {tintKeys,tintTargets} from './slot-tint.mjs';
import {documentSession} from './model.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {propertySampler} from './property-tracks.mjs';

test('S08 · 六帧刀光和武器独立，换装沿用插槽颜色和时间',()=>{
  const m=slash(),session=documentSession(m);
  session.dispatch(tintKeys(m,'weapon',null,0,{darkR:.6,lightR:.2,alpha:.8}));
  const actor=createInstance(loadModel(m));
  const initial=actor.update(.32).modeling;
  assert.equal(initial.slots.trail,'arc5');
  assert.deepEqual(initial.slotTints.arc5,[.4,.93,1,0,0,0,1]);
  assert.ok(Math.abs(initial.slotTints.sword[0]+.4)<1e-8);
  const next=actor.wear(['frost']).modeling;
  assert.equal(next.slots.weapon,'ice');assert.equal(next.slots.trail,'arc5');
  assert.deepEqual(next.slotTints.moon,initial.slotTints.sword);
  assert.equal(next.slotTints.sword,undefined);
  assert.equal(actor.elapsed,.32);
  assert.equal(actor.update(.08).modeling.slots.trail,'arc6');
  const guard=actor.update(.1).modeling.slotTints.helmet;
  assert.deepEqual(guard,[.83,.48,.23,.17,0,0,1]);actor.dispose();
  assert.equal(tintTargets(m).size,9);
  session.dispatch({op:'undo'});assert.equal(tintTargets(m).size,7);
});

test('S08 · 片段渐入、遮罩、叠加、负斜率、重复键和非法值',()=>{
  const m=slash(),session=documentSession(m);
  const write=(t,v)=>session.dispatch(tintKeys(m,'trail','hurt',t,v));
  write(0,{darkB:.25,lightR:.9,alpha:.25});write(.4,{darkB:.65,lightR:.3});write(.4,{lightR:.5});
  const sample=propertySampler(m);
  const layer={clip:'hurt',local:.2,mode:'override',weight:.5};
  const p=sample(.32,[layer]);
  assert.ok(Math.abs(p.tints.trail.lightR-.55)<1e-9);
  assert.equal(p.tints.trail.alpha,.625);
  assert.equal(sample(.32,[{...layer,mask:new Set(['guard'])}]).tints.trail.lightR,undefined);
  assert.equal(sample(.32,[{...layer,weight:1,mode:'add'}]).tints.trail.alpha,.25);
  assert.throws(()=>write(.4,{darkG:1.1}),/范围/);
  assert.throws(()=>session.dispatch({op:'slot.set',value:{...m.rig.slots[0],tint:{foo:0}}}),/插槽双色/);
  assert.deepEqual(session.model.animation.clips.find(c=>c.id==='hurt').propertyTracks.filter(r=>r.kind==='tint').map(r=>r.keys.length),[2,2,1]);
});
