import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';

test('a part supplied by an agent is not labelled as a user selection',()=>{
  const s=documentSession(blankProject('pin',90,100));
  s.dispatch({op:'create',tag:'path',id:'pin',attrs:{d:'M0 0L8 6L4 2Z'}});
  const command={op:'structure.part',id:'pin',kind:'accessory',targets:['pin'],reviewer:'agent',
    axis:{root:[0,0],tip:[8,6]},note:'沿金属夹口取支点'};
  s.dispatch(command);
  const p=s.model.structure.parts.find(p=>p.id==='review/pin');
  assert.equal(p.confirmation.source,'agent-review');
  assert.equal(p.axis.basis,'agent-review');
  assert.deepEqual(p.evidence,['agent-selected-source-objects']);
  assert.equal(p.inference,null);
});

test('an omitted group can be reviewed, bound, rechecked and reopened without promoting the review to a prediction',()=>{
  const doc=documentSession(blankProject('review',90,100));
  const send=cmd=>doc.dispatch(cmd),find=()=>doc.model.structure.parts.find(p=>p.id==='review/pin');
  send({op:'batch',commands:[{op:'create',tag:'g',id:'g42',attrs:{transform:'translate(10 8)'}},
    {op:'create',tag:'path',id:'p8',parent:'g42',attrs:{d:'M0 0L12 0L8 6Z'}}]});
  send({op:'structure.analyze'});
  const cmd={op:'structure.part',id:'pin',targets:['g42'],kind:'accessory',axis:{root:[10,8],tip:[22,8]},note:'可见装饰'};
  const before=structuredClone(doc.model);
  for(const change of [{targets:['g42','p8']},{targets:['absent']},{axis:{root:[1,2],tip:[1,2]}},{owner:'missing'},{kind:'unrecognized'}]){
    assert.throws(()=>send({...cmd,...change}));assert.deepEqual(doc.model,before);
  }
  send(cmd);assert.equal(find().confirmation.source,'local-review');assert.equal(find().inference,null);
  assert.deepEqual(find().bounds,[10,8,22,14]);assert.equal(doc.model.history.entries.at(-1).deltas.length,1);
  send({op:'structure.analyze'});assert.equal(find().origin,'local-selection');
  const bind={op:'structure.bind',id:'review/pin',parameter:'tilt'};
  const draft=doc.preview(bind).model;assert.equal(draft.rig.skins[0].target,'g42');assert.equal(doc.model.rig.skins?.length??0,0);
  send(bind);assert.deepEqual(doc.model.rig.skins,draft.rig.skins);send({op:'undo'});assert.equal(doc.model.rig.skins?.length??0,0);
  send({op:'redo'});const reopened=documentSession(structuredClone(doc.model));
  assert.deepEqual(reopened.model.structure,doc.model.structure);assert.deepEqual(reopened.model.rig,doc.model.rig);
  send({op:'point',id:'p8',index:1,x:14,y:0});send({op:'structure.analyze'});
  assert.throws(()=>send(bind),/局部确认/);send(cmd);send(bind);
  send({op:'structure.confirm',id:'review/pin'});assert.equal(find().inference,null);
  send({op:'batch',commands:[{...cmd,targets:['p8']},bind]});
  assert.deepEqual(doc.model.rig.skins.map(s=>s.target),['p8']);
  send({op:'undo'});assert.deepEqual(doc.model.rig.skins.map(s=>s.target),['g42']);
});
