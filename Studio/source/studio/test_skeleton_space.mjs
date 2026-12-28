import assert from 'node:assert/strict';
import {makeSkeleton} from './skeleton.mjs';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

const origin=(id,x,y,angle,parent=null)=>({id,x,y,angle,parent,length:10});
const bones=[origin('a',15,30,90),origin('driver',8,0,25,'a'),origin('b',-20,40,-35),origin('follower',6,3,-15,'b')];
const copy={id:'follow',type:'copy',from:'driver',bone:'follower',channels:['x','y','angle'],space:'world',offset:{x:3,y:-2,angle:20}};
const state=constraints=>makeSkeleton({bones,constraints,parameters:{}})({}).world;
const xy=m=>m.slice(4),angle=m=>Math.atan2(m[1],m[0])*180/Math.PI;
const wrap=a=>((a+540)%360)-180;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
const base=state([]),source=base.get('driver'),rest=base.get('follower');
const samples=[];
for(const mix of [0,.25,.5,1]){
  const result=state([{...copy,mix}]).get('follower');
  for(const [i,offset] of [3,-2].entries())near(result[4+i],rest[4+i]+(source[4+i]+offset-rest[4+i])*mix);
  near(wrap(angle(result)-angle(rest)),wrap(angle(source)+20-angle(rest))*mix);
  const onlyX=state([{...copy,channels:['x'],mix}]).get('follower');
  near(onlyX[4],result[4]);near(onlyX[5],rest[5]);near(angle(onlyX),angle(rest));
  samples.push({mix,origin:xy(result),angle:angle(result),xOnly:xy(onlyX)});
}
const local=state([{...copy,space:'local'}]).get('follower');
const generated=state([]),parent=generated.get('b');
near(local[4],parent[4]+parent[0]*11-parent[2]*2);near(local[5],parent[5]+parent[1]*11-parent[3]*2);near(angle(local),10);
const reach={id:'reach',type:'ik',bones:['follower'],targetBone:'driver'};
for(const mix of [0,.4,1]){
  const limit={id:'limit',type:'limit',bone:'a',min:0,max:50,mix};
  const m=state([limit]).get('a');near(angle(m),90+(50-90)*mix);
  const solved=makeSkeleton({bones,constraints:[reach,limit],parameters:{}})({});
  assert.equal(solved.ik.reach.changedBy.length,mix===0?0:1);
}
const doc=modelingFixture();doc.rig.bones=bones;doc.rig.constraints=[];doc.rig.skins=[];doc.rig.forms=[];
const session=documentSession(doc),set=c=>session.dispatch({op:'constraint.set',value:c});
set(copy);set(reach);
session.dispatch({op:'constraint.move',id:'reach',index:0});assert.deepEqual(doc.rig.constraints.map(c=>c.id),['reach','follow']);
session.dispatch({op:'undo'});assert.deepEqual(doc.rig.constraints.map(c=>c.id),['follow','reach']);
session.dispatch({op:'redo'});assert.deepEqual(doc.rig.constraints.map(c=>c.id),['reach','follow']);
const revision=doc.revision;
assert.throws(()=>set({...copy,space:'global'}),/空间/);assert.throws(()=>set({...copy,bone:'a'}),/之下/);
assert.throws(()=>session.dispatch({op:'constraint.move',id:'reach',index:3}),/排序/);assert.equal(doc.revision,revision);
const plain=modelingFixture();plain.rig.bones=[...bones,origin('charm',3,6,25,'driver')];plain.rig.constraints=[];plain.rig.skins=[];plain.rig.forms=[];
const editor=documentSession(plain),world=()=>makeSkeleton(plain.rig)({}).world,initial=world();
editor.dispatch({op:'skeleton.reparent',id:'driver',parent:'b'});
let treeError=0;for(const name of ['driver','charm'])for(const [i,v] of initial.get(name).entries())treeError=Math.max(treeError,Math.abs(v-world().get(name)[i]));
assert.ok(treeError<1e-9);assert.throws(()=>editor.dispatch({op:'skeleton.reparent',id:'b',parent:'charm'}),/子树/);
editor.dispatch({op:'undo'});assert.equal(plain.rig.bones.find(b=>b.id==='driver').parent,'a');
editor.dispatch({op:'skeleton.reparent',id:'driver',parent:'b',keepWorld:false});
assert.deepEqual(plain.rig.bones.find(b=>b.id==='driver'),{...bones[1],parent:'b'});assert.ok(Math.abs(initial.get('driver')[4]-world().get('driver')[4])>5);
editor.dispatch({op:'skeleton.reparent',id:'follower',parent:null});assert.equal(plain.rig.bones.find(b=>b.id==='follower').parent,null);
console.log(JSON.stringify({worldCopy:samples,localCopy:{origin:xy(local),angle:angle(local)},rotationLimitMix:[0,.4,1],
  historyOrder:doc.rig.constraints.map(c=>c.id),keepWorldSubtreeMatrixMaxError:treeError},null,2));
