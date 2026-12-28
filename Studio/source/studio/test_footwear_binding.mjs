import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

function setup(){
  const m=modelingFixture();m.source.svg.push(['g',{id:'shoe-stack'},['path',{id:'shoe-paint',d:'M20 95h18v12H20z M94 95h18v12H94z'}]]);
  const s=documentSession(m);s.dispatch({op:'structure.analyze'});
  const copy=structuredClone(m.structure);copy.sourceRevision=m.revision;
  const p=copy.parts.find(p=>p.id==='shoe-paint');p.kind='accessory';p.status='candidate';
  const regions=['left','right'].map((side,i)=>({side,root:[30+74*i,95],tip:[27+74*i,101],box:[20+74*i,95,38+74*i,107],margin:3,sourcePixels:100,viewAgreement:1}));
  p.footwearReview={decision:'shoe',sideReason:'both-sides-in-source-paint',bilateral:{sourceFingerprint:sourceFingerprint(m),
    method:'paired-visible-shoe-islands/1',space:'svg-rest-user',status:'candidate',regions}};
  s.dispatch({op:'structure.import',value:copy});return s;
}

const cmd={op:'structure.bindFootRegions',id:'shoe-paint',note:'核对原鞋面、踝点和叠绘。'};
test('sole paint is the default and choosing an ancestor separately records the scope',()=>{
  for(const target of [undefined,'shoe-stack']){
    const s=setup(),input={...cmd,target},m=s.model,source=structuredClone(m.source),before=m.rig.bones.length;
    const future=s.preview(input).model;s.dispatch(input);assert.deepEqual(future.rig,m.rig);assert.deepEqual(source,m.source);
    assert.equal(m.rig.skins.at(-1).target,target??'shoe-paint');assert.equal(m.rig.bones.length,before+3);
    assert.deepEqual(m.rig.bones.slice(-2).map(b=>b.evidence.side),['left','right']);
    assert(m.rig.bones.slice(-2).every(b=>b.evidence.scope===(target?'reviewed-ancestor-group':'source-paint')));
    assert.throws(()=>s.dispatch(input),/已有蒙皮/);s.dispatch({op:'undo'});assert.equal(m.rig.bones.length,before);
    s.dispatch({op:'redo'});assert.deepEqual(future.rig,m.rig);
  }
});

test('refuse unrelated sources, stale pairs, overlapping transitions and unsupported parts atomically',()=>{
  const s=setup(),before=structuredClone(s.model.rig);
  for(const [patch,message] of [[{target:'paper'},/包含/],[{note:''},/复核/],[{id:'paper'},/候选/]])assert.throws(()=>s.dispatch({...cmd,...patch}),message);
  const record=s.model.structure.parts.find(p=>p.id===cmd.id).footwearReview.bilateral;
  record.regions[1].box=record.regions[0].box;assert.throws(()=>s.dispatch(cmd),/重叠/);assert.deepEqual(s.model.rig,before);
  record.sourceFingerprint='a'.repeat(64);assert.throws(()=>s.dispatch(cmd),/重新复核/);
});

test('correct one ankle in source space while retaining the model evidence and the opposite ankle',()=>{
  const s=setup(),record=s.model.structure.parts.find(p=>p.id===cmd.id).footwearReview.bilateral;
  const pair=structuredClone(record),root=[31,92],right=pair.regions.find(r=>r.side==='right');
  for(const roots of [{left:[1]},{east:root},{left:[Infinity,4]},{left:pair.regions[0].tip}])assert.throws(()=>s.dispatch({...cmd,roots}),/踝点/);
  s.dispatch({...cmd,roots:{left:root}});
  const [l,r]=s.model.rig.bones.slice(-2);
  assert.deepEqual([l.x,l.y],root);assert.deepEqual(l.evidence.predictedRoot,pair.regions[0].root);
  assert.equal(l.evidence.axisBasis,'reviewed-ankle');assert.deepEqual([r.x,r.y],right.root);assert.deepEqual(pair,record);
});

test('changing an ankle retires its uncommitted measurements and undo restores them; authored skins survive',()=>{
  const s=setup(),m=s.model,record=structuredClone(m.structure);s.dispatch(cmd);const saved=structuredClone(m.rig);
  s.dispatch({op:'structure.limbJoint',name:'left_elbow',xy:[42,40],note:'已观察手肘'});
  assert.deepEqual(m.structure.parts.find(p=>p.id===cmd.id).footwearReview,record.parts.find(p=>p.id===cmd.id).footwearReview);
  s.dispatch({op:'structure.limbJoint',name:'left_ankle',xy:[31,92],note:'在原画辨认踝点'});
  assert(!m.structure.parts.find(p=>p.id===cmd.id).footwearReview);assert.deepEqual(m.rig,saved);
  assert.throws(()=>s.preview(cmd),/缺少/);s.dispatch({op:'undo'});
  assert.deepEqual(m.structure.parts.find(p=>p.id===cmd.id).footwearReview,record.parts.find(p=>p.id===cmd.id).footwearReview);
});

function stackedSource(){
  const m=modelingFixture(),root=[40,90];
  for(const [i,target] of ['paint-a','paint-b','other-foot'].entries())m.source.svg.push(['path',{id:target,d:'M'+(34+i*4)+' 90h12v9h-12z'}]);
  const s=documentSession(m);s.dispatch({op:'structure.limbJoint',name:'right_ankle',xy:root,note:'踝点来自原画'});
  const inference=structuredClone(m.structure);inference.sourceRevision=m.revision;inference.footwearReview={};
  for(const target of ['paint-a','paint-b','other-foot']){
    const p=inference.parts.find(v=>v.id===target);p.kind='accessory';p.status='candidate';
    p.footwearReview={decision:'shoe',sideHypothesis:target==='other-foot'?'left':'right',visiblePixels:40};
    p.anchorCandidates=[{basis:'reviewed-foot-ankle',root,tip:[42,98]}];
  }
  s.dispatch({op:'structure.import',value:inference});return {s,m,root};
}

test('a manually chosen source can reuse the reviewed joint when material parsing abstains',()=>{
  const {s,m,root}=stackedSource(),target='paper',name='right_ankle',tip=[53,104];
  const part={op:'structure.part',id:'manual-shoe',kind:'accessory',targets:[target],axis:{rootJoint:name,tip},note:'从原稿确认鞋面'};
  const bind={op:'structure.bind',id:'review/manual-shoe',parameter:'turn'};
  const axis=()=>m.structure.parts.find(p=>p.id===bind.id).axis;
  const rigBefore=structuredClone(m.rig);
  assert.throws(()=>s.preview({...part,axis:{rootJoint:'left_ankle',tip}}),/缺少当前关节/);
  assert.throws(()=>s.preview({...part,axis:{...part.axis,root:[10,99]}}),/不一致/);
  s.dispatch(part);
  assert.deepEqual(axis().root,root);assert.equal(axis().rootJoint,name);assert(Number.isInteger(axis().rootJointRevision));
  const draft=s.preview(bind).model;s.dispatch(bind);assert.deepEqual(draft.rig,m.rig);
  s.dispatch({op:'undo'});assert.deepEqual(m.rig,rigBefore);s.dispatch({op:'redo'});
  const oldControl=structuredClone(m.rig),revised=[42,92];
  s.dispatch({op:'structure.limbJoint',name,xy:revised,note:'重新核对原图'});
  assert.deepEqual(m.rig,oldControl);assert.throws(()=>s.preview(bind),/位置已修订/);
  s.dispatch(part);s.dispatch(bind);
  assert.deepEqual(axis().root,revised);
  const bone=m.rig.bones.find(b=>b.id==='auto/'+bind.id);assert.deepEqual([bone.x,bone.y],revised);
  s.dispatch({op:'structure.limbJoint',name,xy:null});assert.throws(()=>s.preview(bind),/缺少当前关节/);
});

test('explicit same-side source paints share one editable ankle bone; other materials, stale axes and existing skins are refused',()=>{
  const {s,m,root}=stackedSource();
  const cmd={op:'structure.bindFootStack',side:'right',parts:['paint-a','paint-b'],note:'核对鞋面和底边'},old=structuredClone(m.rig);
  for(const parts of [['paint-a','other-foot'],['paint-a','paint-a'],[]])assert.throws(()=>s.preview({...cmd,parts}),/绘片/);
  s.dispatch({op:'skin.set',value:{id:'earlier',target:'paint-b',weights:{lower:1}}});
  assert.throws(()=>s.preview(cmd),/已有蒙皮/);s.dispatch({op:'undo'});assert.deepEqual(m.rig,old);
  const draft=s.preview(cmd).model;s.dispatch(cmd);assert.deepEqual(m.rig,draft.rig);assert.equal(m.rig.bones.length,old.bones.length+1);
  const bone=m.rig.bones.at(-1);assert.deepEqual(bone.evidence.joint.xy,root);assert.deepEqual(bone.evidence.selected.map(r=>r.target),cmd.parts);
  assert.deepEqual(m.rig.skins.slice(-2).map(v=>v.weights),cmd.parts.map(()=>({[bone.id]:1})));
  assert.throws(()=>s.dispatch(cmd),/已有叠绘控制/);s.dispatch({op:'undo'});assert.deepEqual(m.rig,old);s.dispatch({op:'redo'});assert.deepEqual(m.rig,draft.rig);
  s.dispatch({op:'undo'});s.dispatch({op:'style',id:'paint-b',name:'fill',value:'#a96670'});assert.throws(()=>s.preview(cmd),/过期/);
});

test('installing a fixed contact is atomic and preserves existing actions, other skins and edited weights',()=>{
  const {s,m}=stackedSource();
  s.dispatch({op:'structure.bindFootStack',side:'right',parts:['paint-a'],note:'登记踝轴'});
  const prior=structuredClone(m.rig),oldMotion=structuredClone(m.animation),cmd={op:'structure.attachFootStack',side:'right',
    parts:['paint-a','paint-b'],shared:[],seam:[[32,90],[49,91]],depth:2,note:'保留鞋口线'};
  for(const [patch,re] of [[{parts:['paint-b']},/保留已有/],[{depth:0},/过渡/],[{shared:['sleeve']},/重叠/],[{seam:[[22,1],[22,1]]},/重合/]])
    assert.throws(()=>s.dispatch({...cmd,...patch}),re);
  assert.deepEqual(m.rig,prior);const future=s.preview(cmd);s.dispatch(cmd);assert.deepEqual(m.rig,future.model.rig);
  assert.deepEqual(m.animation,oldMotion);assert(m.rig.skins.find(k=>k.id==='foot-stack-right/contact').regionBinding.frame);
  assert.equal(m.rig.meshLinks.length,1);s.dispatch({op:'undo'});assert.deepEqual(m.rig,prior);
  const id='auto/review/foot-stack-right/paint-a';
  s.dispatch({op:'skin.set',value:{id,target:'paint-a',weights:{lower:.2,'auto/review/foot-stack-right':.8}}});
  assert.throws(()=>s.preview(cmd),/自定权重/);
});
