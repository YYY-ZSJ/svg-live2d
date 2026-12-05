import assert from 'node:assert/strict';
import test from 'node:test';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession} from './model.mjs';
import {inspectStructure,reviewCommands} from './structure-inspection.mjs';

function fixture(){
  const s=documentSession(modelingFixture());s.dispatch({op:'structure.analyze'});
  const data=structuredClone(s.model.structure);data.sourceRevision=s.model.revision;
  data.parts.find(p=>p.id==='torso').anchorCandidates=[{root:[20,40],tip:[25,67],basis:'test-contact-observation'}];
  data.connections.push({id:'test-contact',part:'torso',owner:'sleeve',type:'contact',status:'candidate'});
  s.dispatch({op:'structure.import',value:data});return s;
}
test('inspection compares local evidence, committed binding, open links and history including an undone choice',()=>{
  const s=fixture(),m=s.model,original=structuredClone(m);
  const a=inspectStructure(m,'torso');
  assert.deepEqual(a.candidates.map(o=>o.id),['current','axis/0']);assert.equal(a.connections[0].status,'candidate');
  assert.equal(a.completion.basis,'unknown');
  const cmd=reviewCommands(m,'torso','axis/0',{bind:true,note:'局部接触观察'}),draft=s.preview(cmd);
  assert.deepEqual(m,original);s.dispatch(cmd);assert.deepEqual(draft.model,m);
  assert.equal(m.rig.skins.find(x=>x.target==='torso').weights['auto/torso'],1);
  let r=inspectStructure(m,'torso');assert.ok(r.bindings.some(x=>x.type==='skeleton'&&x.id==='auto/torso'));
  assert.ok(r.candidates.some(x=>x.id==='inference'&&x.value.axis===null));
  assert.ok(r.history.at(-1).applied);assert.equal(r.history.at(-1).note,'局部接触观察');
  assert.equal(r.connections[0].status,'candidate');s.dispatch({op:'undo'});
  assert.equal(inspectStructure(m,'torso').history.at(-1).applied,false);
  assert.ok(!m.rig.skins.some(x=>x.target==='torso'));
  s.dispatch({op:'redo'});assert.deepEqual(inspectStructure(documentSession(structuredClone(m)).model,'torso'),{...r,revision:m.revision});
  const sleeve=inspectStructure(m,'sleeve');
  assert.ok(sleeve.bindings.some(x=>x.type==='skin'));assert.ok(sleeve.bindings.some(x=>x.type==='form'));
  assert.throws(()=>s.preview(reviewCommands(m,'sleeve','current',{bind:true})),/一个蒙皮/);
});
test('source edit stops reuse of old evidence and leaves the source drawing and controls intact',()=>{
  const s=fixture(),before=reviewCommands(s.model,'torso','axis/0',{bind:true});
  s.dispatch({op:'style',id:'torso',name:'fill',value:'#794548'});
  assert.throws(()=>s.dispatch(before),/版本冲突/);assert.equal(inspectStructure(s.model,'torso').candidates[1].sourceState,'stale');
  const state=structuredClone(s.model);assert.throws(()=>reviewCommands(s.model,'torso','axis/0'),/源依据/);assert.deepEqual(s.model,state);
});
