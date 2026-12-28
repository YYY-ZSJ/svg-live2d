import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {editTopology,foldedFaces} from './skin-topology.mjs';
import {checkCage} from './modeling-check.mjs';
import {checkRefinements,refinePositions,paintRefinements} from './skin-refinement.mjs';
import {writeFileSync} from 'node:fs';

const m=modelingFixture(),s=documentSession(m),skin=()=>m.rig.skins.find(x=>x.id==='woven'),form=()=>m.rig.forms.find(f=>f.id==='bulge');
const cmd=(action,details)=>s.dispatch({op:'skin.topology',id:'woven',action,...details});
const base=structuredClone(skin()),faceId=2,t=base.mesh.triangles[faceId],coords=[.2,.25,.55];
s.dispatch({op:'skin.lock',id:'woven',bone:'upper',vertices:t,locked:true});
cmd('splitFace',{triangle:faceId,weights:coords});
const n=base.mesh.vertices.length,added=skin().mesh.vertices[n],offset=form().keys[0].value.offsets[n],old=base.mesh.vertices;
const expected=list=>[0,1].map(k=>t.reduce((v,j,i)=>v+list[j][k]*coords[i],0));
assert.deepEqual(added,expected(old));assert.deepEqual(offset,expected(form().keys[0].value.offsets));assert.ok(skin().weightLocks.upper.includes(n));
const weights=skin().vertexWeights[n];
assert.ok(Math.abs((weights.lower??0)-t.reduce((v,j,i)=>v+base.vertexWeights[j].lower*coords[i],0))<1e-12);
const deformed=skin().mesh.vertices.map(([x,y])=>[x+Math.sin(y/30)*x,y+x*y*.04]);
refinePositions(skin().mesh,deformed);assert.deepEqual(deformed[n],expected(deformed));
const afterFace=structuredClone(skin()),originalForm=structuredClone(form());
cmd('splitEdge',{edge:[t[0],t[2]],t:.33});
assert.equal(skin().mesh.vertices.length,n+2);assert.equal(skin().mesh.triangles.length,base.mesh.triangles.length+4);
checkCage(skin().mesh);checkRefinements(skin().mesh);assert.equal(form().keys[0].value.offsets.length,n+2);
s.dispatch({op:'undo'});assert.deepEqual(skin(),afterFace);assert.deepEqual(form(),originalForm);
const key=structuredClone(form().keys[0]);key.value.offsets[n]=[4,6];
s.dispatch({op:'form.key',id:'bulge',...key});assert.equal(skin().mesh.refinements.length,0);
s.dispatch({op:'undo'});assert.deepEqual(skin(),afterFace);assert.deepEqual(form(),originalForm);
cmd('release',{vertex:n});assert.equal(skin().mesh.refinements.length,0);s.dispatch({op:'undo'});
const square={mesh:{vertices:[[0,0],[100,0],[100,20],[0,20]],triangles:[[0,1,2],[0,2,3]]}};
const sitting=[[0,0],[24,11],[100,20],[0,20]],fixed=editTopology(square,{action:'repair',posed:sitting},[]).skin.mesh;
checkCage(fixed);assert.deepEqual(fixed.triangles,[[1,3,0],[3,1,2]]);
const located=foldedFaces(square.mesh,sitting,[0])[0];assert.equal(located.areaRatio,-.31);
const boundary=editTopology(square,{action:'splitEdge',edge:[0,1]},[]).skin.mesh;assert.equal(boundary.triangles.length,3);checkCage(boundary);
assert.throws(()=>editTopology(square,{action:'flip',edge:[0,1]},[]),/凸四边形/);
assert.throws(()=>editTopology(square,{action:'repair',posed:square.mesh.vertices.map(([x,y])=>[-x,y])},[]),/姿态/);
assert.throws(()=>editTopology(square,{action:'splitFace',triangle:0,weights:[0,.5,.5]},[]),/重心/);
assert.throws(()=>editTopology(square,{action:'moveFace',triangle:0,to:-1},[]),/三角形/);
{
  const inner=editTopology(base,{action:'splitFace',triangle:2,weights:coords},[]).skin;
  const nested=editTopology(inner,{action:'splitFace',triangle:3},[]).skin;
  const around=editTopology(nested,{action:'splitEdge',edge:base.mesh.triangles[0].slice(0,2),t:.3},[]).skin;
  const grouped=paintRefinements(around.mesh);
  assert.deepEqual(grouped.faces.map(f=>f.t),base.mesh.triangles);
  const vertices=around.mesh.vertices.map(([x,y])=>[x+y,2*x-y]);
  refinePositions(around.mesh,vertices);
  assert.ok(grouped.applies(vertices));
  vertices.at(-1)[0]+=.01;
  assert.ok(!grouped.applies(vertices));
  const shifted=editTopology(inner,{action:'moveFace',triangle:3,to:0},[]).skin;
  assert.equal(paintRefinements(shifted.mesh),undefined);
}

const metrics={faceAdded:added,weights,offset,sharedEdgeFacesAdded:2,boundaryEdgeFacesAdded:1,lockedShareMigrated:true,
  localKeyEditReleasesRefinement:true,rejectWholeInversion:true,before:located,after:fixed.triangles};
const json=JSON.stringify(metrics,null,2);console.log(json);if(process.argv[2])writeFileSync(process.argv[2],json+'\n');
