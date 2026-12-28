import assert from 'node:assert/strict';
import test from 'node:test';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {pinChoices,pinPlan} from './structure-pin.mjs';

const options={target:'shoeTrim',replace:'shoe',kind:'accessory',parameter:'swing',root:[94,22],tip:[99,62],note:'沿鞋口外侧'};
function fixture(){
  const doc=documentSession(blankProject('shirt',140,240));
  for(const [id,x] of [['shoe',1],['shoeTrim',90]])
    doc.dispatch({op:'create',tag:'rect',id,attrs:{x:String(x),y:'20',width:'24',height:'64'}});
  doc.dispatch({op:'structure.analyze'});
  doc.dispatch({op:'structure.bind',id:'shoe',parameter:'swing',gain:-.75});
  doc.dispatch({op:'track',name:'swing',keys:[[0,0],[.5,6],[1,0]]});
  return doc;
}

test('correcting a wrong rigid part preserves the track and the original candidate',()=>{
  const doc=fixture(),m=doc.model,before=structuredClone(m),cmd=pinPlan(m,options);
  assert.equal(pinChoices(m)[0].gain,-.75);
  const draft=doc.preview(cmd).model;
  assert.deepEqual(m,before);
  assert.deepEqual(draft.rig.skins.map(s=>s.target),['shoeTrim']);
  assert.deepEqual(draft.rig.bones.map(b=>[b.id,b.x,b.y,b.drivers.angle[0].gain]),[['auto/shoeTrim',94,22,-.75]]);
  assert.deepEqual(draft.animation,before.animation);
  assert.deepEqual(draft.structure.parts[0],before.structure.parts[0]);
  assert.equal(draft.structure.parts[1].inference.kind,'accessory');
  doc.dispatch(cmd);
  assert.deepEqual(m.rig,draft.rig);
  assert.throws(()=>doc.dispatch(cmd),/版本/);
  doc.dispatch({op:'undo'});
  for(const k of ['structure','rig','animation','source'])assert.deepEqual(m[k],before[k]);
  doc.dispatch({op:'redo'});
  assert.deepEqual(documentSession(structuredClone(m)).model.rig,draft.rig);
});

test('repinning the same part never changes its ID or deletes a dependent bone',()=>{
  const doc=fixture(),m=doc.model;
  doc.dispatch({op:'skeleton.set',value:{id:'child',parent:'auto/shoe',x:0,y:0,angle:0,length:2}});
  const before=structuredClone(m);
  assert.throws(()=>doc.dispatch(pinPlan(m,options)));
  assert.deepEqual(m,before);
  doc.dispatch(pinPlan(m,{...options,target:'shoe'}));
  assert.deepEqual(m.rig.bones.map(b=>[b.id,b.x]),[['auto/shoe',94],['child',0]]);
  assert.equal(m.rig.skins.length,1);
});

test('replacement is explicit and cannot overwrite edited controls',()=>{
  const doc=fixture(),m=doc.model;
  assert.throws(()=>pinPlan(m,{...options,target:'shoe',replace:null}),/已有绑定/);
  assert.throws(()=>pinPlan(m,{...options,parameter:'other'}),/保留/);
  assert.throws(()=>pinPlan(m,{...options,tip:options.root}),/支点/);
  doc.dispatch({op:'skeleton.set',value:{...m.rig.bones[0],x:23}});
  assert.throws(()=>pinPlan(m,options),/已调整/);
  doc.dispatch({op:'undo'});
  doc.dispatch({op:'skin.set',value:{...m.rig.skins[0],mesh:{vertices:[[0,16],[32,16],[0,90],[32,90]],triangles:[[0,1,3],[0,3,2]]}}});
  doc.dispatch({op:'skin.lock',id:'auto/shoe/shoe',bone:'auto/shoe',vertices:[0,2],locked:true});
  assert.throws(()=>pinPlan(m,options),/已调整/);
});

test('a visible child omitted from the source analysis can be pinned before scanning',()=>{
  const doc=documentSession(blankProject('pin',100,100)),m=doc.model;
  doc.dispatch({op:'create',tag:'path',id:'braid',attrs:{d:'M0 2L8 9L3 9Z'}});
  doc.dispatch(pinPlan(m,{...options,target:'braid',replace:null,reviewer:'agent',note:'发带'}));
  assert.equal(m.structure.parts.at(-1).confirmation.source,'agent-review');
  assert.equal(m.rig.skins[0].target,'braid');
  doc.dispatch(pinPlan(m,{...options,target:'braid',replace:'review/pin-braid',root:[5,1]}));
  assert.equal(m.rig.bones[0].x,5);
});

test('full precision legacy length and sorted JSON keys remain eligible',()=>{
  const doc=fixture(),m=doc.model;
  m.rig.bones[0].length+=Number.EPSILON*64;
  m.rig.skins[0]=Object.fromEntries(Object.entries(m.rig.skins[0]).reverse());
  doc.dispatch(pinPlan(m,options));
  assert.equal(m.rig.bones[0].id,'auto/shoeTrim');
  m.rig.bones[0].length+=.000001;
  assert.throws(()=>pinPlan(m,{...options,replace:'shoeTrim'}),/已调整/);
});

function multi(){
  const doc=documentSession(blankProject('uniform',180,120));
  for(const [i,id] of ['panel','obstacle','button','stitch'].entries()){
    doc.dispatch({op:'create',tag:'rect',id,attrs:{x:String(15+i*10),y:'30',width:'35',height:'63'}});
  }
  doc.dispatch(pinPlan(doc.model,{...options,target:undefined,targets:['panel','button'],replace:null}));
  return doc;
}

test('one skeleton for separate paints without regrouping, add and remove companions on the same bone',()=>{
  const doc=multi(),m=doc.model,before=structuredClone(m);
  const [choice]=pinChoices(m);
  assert.deepEqual(choice.targets,['panel','button']);
  const bone='auto/'+choice.id;
  assert.deepEqual(m.rig.bones.map(b=>b.id),[bone]);
  assert.deepEqual(m.rig.skins.map(s=>s.weights),[{[bone]:1},{[bone]:1}]);
  const cmd=pinPlan(m,{...options,target:'panel',targets:['panel','stitch'],replace:choice.id});
  doc.dispatch(cmd);
  assert.deepEqual(m.rig.skins.map(s=>s.target),['panel','stitch']);
  assert.deepEqual(m.source,before.source);
  assert.equal(m.rig.bones[0].id,bone);
  assert.deepEqual(m.structure.parts.find(p=>p.id===choice.id).visible.targets,['panel','stitch']);
  doc.dispatch({op:'undo'});
  for(const k of ['rig','structure','source','animation'])assert.deepEqual(m[k],before[k]);
  doc.dispatch({op:'redo'});
  doc.dispatch(pinPlan(m,{...options,target:'panel',replace:choice.id}));
  assert.deepEqual(m.rig.skins.map(s=>s.target),['panel']);
  doc.dispatch(pinPlan(m,{...options,target:'obstacle',replace:choice.id}));
  assert.deepEqual(m.rig.skins.map(s=>s.target),['obstacle']);
});

test('a changed second skin or conflicting companion cannot be overwritten by a group change',()=>{
  const doc=multi(),m=doc.model;
  const plan=()=>pinPlan(m,{...options,target:'panel',targets:['panel','stitch'],replace:pinChoices(m)[0].id});
  const second=m.rig.skins[1];
  doc.dispatch({op:'skin.set',value:{...second,mesh:{vertices:[[35,30],[70,30],[35,93]],triangles:[[0,1,2]]}}});
  const before=structuredClone(m);
  assert.throws(plan,/已调整/);
  assert.deepEqual(m,before);
  doc.dispatch({op:'undo'});
  doc.dispatch(pinPlan(m,{...options,target:'stitch',replace:null,parameter:'other'}));
  assert.throws(plan,/已有绑定/);
  assert.throws(()=>pinPlan(m,{...options,target:'stitch',targets:['stitch','stitch']}),/重复/);
});

test('a previously reviewed group can be picked again without losing its note or reusing it as agent evidence',()=>{
  const doc=multi(),m=doc.model,old=pinChoices(m)[0];
  assert.deepEqual(old.axis.root,options.root);
  const swap={...options,target:'obstacle',replace:old.id,note:'临时检查遮挡'};
  doc.dispatch(pinPlan(m,swap));
  const back={...options,target:'panel',targets:old.targets,replace:pinChoices(m)[0].id,note:''};
  assert.throws(()=>doc.dispatch(pinPlan(m,{...back,reviewer:'agent'})),/判断依据/);
  doc.dispatch(pinPlan(m,back));
  assert.deepEqual(pinChoices(m)[0],old);
  assert.equal(m.structure.parts.find(p=>p.id===old.id).confirmation.note,options.note);
  assert.deepEqual(m.rig.skins.map(s=>s.target),old.targets);
});
