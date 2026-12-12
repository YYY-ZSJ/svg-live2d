import assert from 'node:assert/strict';
import test from 'node:test';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession} from './model.mjs';
import {inspectStructure,reviewCommands} from './structure-inspection.mjs';
import {blankProject} from './project-settings.mjs';

test('repeated analysis leaves preview, history and the redo branch intact',()=>{
  const s=documentSession(modelingFixture()),m=s.model,scan={op:'structure.analyze'};
  s.dispatch({op:'batch',commands:[scan,scan]});
  assert.equal(m.history.entries[0].deltas.length,1);
  const rename={op:'project.set',title:'新标题'};
  s.dispatch({op:'batch',commands:[scan,rename,scan]});
  assert.equal(m.history.entries[1].deltas.length,1);
  s.dispatch({op:'undo'});
  const before=structuredClone(m);
  assert.deepEqual(s.preview(scan).model,before);
  assert.equal(s.dispatch({op:'batch',commands:[scan,scan]}),before.revision);
  assert.deepEqual(m,before);
  assert.throws(()=>s.dispatch({...scan,expectRevision:0}),/版本冲突/);
  assert.throws(()=>s.dispatch({...scan,expectSourceFingerprint:'old'}),/指纹冲突/);
  s.dispatch({op:'redo'});
  assert.equal(m.title,rename.title);
});

test('unchanged review evidence is reused but a new source or changed analysis is undoable',()=>{
  const s=documentSession(modelingFixture()),m=s.model,scan={op:'structure.analyze'};
  s.dispatch(scan);
  s.dispatch({op:'structure.confirm',id:'torso',value:{kind:'clothing'},reviewer:'agent',note:'核对躯干衣物'});
  s.dispatch({op:'structure.reject',id:'paper',note:'背景'});
  const before=structuredClone(m);
  s.dispatch(scan);
  assert.deepEqual(m,before);
  s.dispatch({op:'style',id:'torso',name:'fill',value:'#794548'});
  const edited=structuredClone(m.structure);
  s.dispatch(scan);
  const refreshed=structuredClone(m.structure);
  assert.notEqual(refreshed.sourceFingerprint,edited.sourceFingerprint);
  assert.equal(refreshed.parts.find(p=>p.id==='torso').kind,'clothing');
  assert.equal(refreshed.parts.find(p=>p.id==='paper').status,'rejected');
  s.dispatch({op:'undo'});
  assert.deepEqual(m.structure,edited);
  s.dispatch({op:'redo'});
  assert.deepEqual(m.structure,refreshed);
  const revision=m.revision;
  assert.equal(s.dispatch(scan),revision);
  const imported={...refreshed,sourceRevision:revision,method:'other-analysis'};
  s.dispatch({op:'structure.import',value:imported});
  s.dispatch(scan);
  assert.equal(m.structure.method,refreshed.method);
  s.dispatch({op:'undo'});
  assert.equal(m.structure.method,imported.method);
});

test('named hair keeps its children and technical IDs do not invent face parts',()=>{
  const model=blankProject('layers',100,100);
  const path=id=>['path',{id,d:'M0 0L5 7'}];
  model.source.svg.push(
    ['g',{id:'tail_right','inkscape:label':'右后马尾'},path('native-path-1')],
    ['g',{id:'tail_left','aria-label':'左后长发'},path('native-path-2')],
    ['g',{id:'body'},['ellipse',{id:'native-ellipse-1',rx:2,ry:3}],path('clip-edge')],
    path('upper_lip'),path('lowerLip'),path('tail'));
  const session=documentSession(model);
  session.dispatch({op:'structure.analyze'});
  assert.deepEqual(model.structure.parts.map(p=>[p.id,p.kind]),[
    ['tail_right','hair'],['tail_left','hair'],['body','body'],
    ['upper_lip','face'],['lowerLip','face'],['tail','unknown']]);
  assert.ok(model.structure.parts.every(p=>!p.axis));
});

test('agent part decisions require evidence and survive preview, binding, history and reopen',()=>{
  const s=fixture(),part={op:'structure.confirm',reviewer:'agent',id:'torso',
    value:{axis:{root:[20,40],tip:[25,67]}},note:'沿躯干中线核对上缘支点'};
  const bind={op:'structure.bind',id:'torso',parameter:'lean'};
  const batch={op:'batch',commands:[part,bind]},before=structuredClone(s.model);
  assert.throws(()=>s.dispatch({...part,note:' '}),/依据/);
  assert.throws(()=>s.dispatch({...part,reviewer:'typo'}),/复核来源/);
  const draft=s.preview(batch);
  assert.deepEqual(s.model,before);
  s.dispatch(batch);
  assert.deepEqual(s.model,draft.model);
  const reopened=documentSession(structuredClone(s.model));
  const report=()=>inspectStructure(reopened.model,'torso');
  assert.equal(report().candidates[0].origin,'agent-review');
  assert.equal(report().history.at(-1).source,'agent-review');
  assert.equal(report().history.at(-1).note,part.note);
  assert.ok(report().bindings.some(b=>b.id==='auto/torso'));
  reopened.dispatch({op:'undo'});
  assert.equal(report().history.at(-1).applied,false);
  reopened.dispatch({op:'redo'});
  reopened.dispatch({op:'structure.analyze'});
  assert.equal(report().candidates[0].origin,'agent-review');
  reopened.dispatch({op:'structure.reject',id:'torso',note:'重新检查轴线'});
  assert.equal(report().candidates[0].origin,'local-review');
});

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
