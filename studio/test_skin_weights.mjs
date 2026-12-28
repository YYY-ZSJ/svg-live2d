import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {normalizedWeights,lockedAt} from './skin-weights.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} ≠ ${b}`);
const points=[[0,0],[10,0],[20,0],[0,10],[10,10],[20,10]];
function setup(){
  const m=modelingFixture();m.rig.bones.push({id:'third',x:27,y:0,angle:90,length:14});
  m.rig.forms=[];m.rig.skins=[{id:'mesh',target:'sleeve',mesh:{vertices:points,triangles:[[0,1,4],[0,4,3],[1,2,5],[1,5,4]]},
    weights:{upper:5,lower:3,third:2}}];
  const session=documentSession(m);
  return {m,send:(op,options)=>session.dispatch({op:'skin.'+op,id:'mesh',...options}),skin:()=>m.rig.skins[0],session};
}
const whole=setup();
whole.send('weight',{vertex:3,bone:'upper',weight:.75});
whole.send('weight',{bone:'third',weight:.4});
const mixed=structuredClone(whole.skin().vertexWeights);
for(const [i,row] of mixed.entries()){
  near(row.third,.4);
  near(row.upper/row.lower,i===3?5:5/3);
}
whole.send('lock',{bone:'third',vertices:[4],locked:true});
const lockedRevision=whole.m.revision;
assert.throws(()=>whole.send('weight',{bone:'third',weight:1}),/顶点 4.*锁定/);
assert.throws(()=>whole.send('weight',{bone:'lower',weight:.7}),/顶点 4.*份额/);
assert.deepEqual(whole.skin().vertexWeights,mixed);
assert.equal(whole.m.revision,lockedRevision);
whole.send('weight',{bone:'lower',weight:.45});
near(whole.skin().vertexWeights[4].third,.4);
near(whole.skin().vertexWeights[4].lower,.45);

const a=setup(),b=setup();
const lock={bone:'lower',vertices:[1,4],locked:true};
const brush={bone:'third',path:[[0,0],[20,0]],radius:4,falloff:'constant',weight:.8};
for(const s of [a,b])s.send('lock',lock);
a.send('brush',brush);b.send('brush',{...brush,path:Array.from({length:41},(_,i)=>[i/2,0])});
assert.deepEqual(a.skin().vertexWeights,b.skin().vertexWeights);
const painted=structuredClone(a.skin().vertexWeights),norm=row=>normalizedWeights(row);
near(painted[0].upper,.125);near(painted[0].lower,.075);near(painted[0].third,.8);
near(painted[1].lower,.3);near(painted[1].third,.7);near(painted[1].upper??0,0);
assert.deepEqual(painted.slice(3),Array(3).fill({upper:5,lower:3,third:2}));
const base=a.m.revision;
assert.throws(()=>a.send('weight',{vertex:1,bone:'lower',weight:.5}),/锁定/);
assert.throws(()=>a.send('weight',{vertex:1,bone:'third',weight:.75}),/份额/);
assert.throws(()=>a.send('brush',{...brush,bone:'bad'}),/不存在/);
assert.throws(()=>a.send('set',{value:{...a.skin(),weightLocks:{}}}),/先解锁/);
assert.throws(()=>a.send('set',{value:{...a.skin(),mesh:{vertices:points,triangles:[[0,1,4],[0,4,3]]}}}),/拓扑/);
assert.equal(a.m.revision,base);
const rejectedRevision=a.m.revision;
a.send('brush',{...brush,mode:'add',weight:.4,strength:.5,path:[[0,4]],radius:8,falloff:'linear'});
near(a.skin().vertexWeights[0].third,.9);near(a.skin().vertexWeights[1].third,.7);
a.session.dispatch({op:'undo'});assert.deepEqual(a.skin().vertexWeights,painted);
a.session.dispatch({op:'redo'});near(a.skin().vertexWeights[0].third,.9);
a.send('brush',{...brush,mode:'subtract',weight:.5,path:[[0,0]],radius:1});near(a.skin().vertexWeights[0].third,.4);
a.send('lock',{bone:'third',locked:true});a.send('lock',{bone:'third',locked:false,vertices:[0]});
assert.deepEqual(a.skin().weightLocks.third,[1,2,3,4,5]);
const saved=a.skin().vertexWeights.map(norm);
a.send('rebind',{reweight:true,bones:['upper'],influences:1});
for(let i=0;i<6;i++){
  const old=saved[i],now=norm(a.skin().vertexWeights[i]);near(Object.values(now).reduce((x,y)=>x+y),1);
  for(const id of ['lower','third'])if(lockedAt(a.skin(),id,i))near(now[id]??0,old[id]);
}
assert.deepEqual(a.skin().vertexWeights[0],{upper:1});
const prepared=structuredClone(a.m);documentSession(prepared);assert.deepEqual(prepared.rig.skins[0],a.skin());
const metrics={brushVertexIds:[0,1,2],lockedVertexIds:[1,4],requestedShare:.8,availableAtLockedVertex:.7,
  preservedLockedShare:.3,linearHalfRadiusAtHalfStrength:.1,strokeSubdivisionIdentical:true,rebindRetainsLocalLocks:true,
  rejectedChangesAddedRevisions:rejectedRevision-base,lockNormalizationBasis:'positive normalized weights'};
const json=JSON.stringify(metrics,null,2);console.log(json);if(process.argv[2])writeFileSync(process.argv[2],json+'\n','utf8');
