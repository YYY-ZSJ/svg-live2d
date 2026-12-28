import test from 'node:test';
import assert from 'node:assert/strict';
import {editTopology} from './skin-topology.mjs';
import {checkCage} from './modeling-check.mjs';
import {regularCage} from './keyforms.mjs';
import {cageBounds} from './skin-extend.mjs';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

test('a new border preserves original triangles, weights, locks, refinements and keyed positions through history',()=>{
  const s=documentSession(modelingFixture()),m=s.model,skin=()=>m.rig.skins.find(t=>t.id==='woven');
  s.dispatch({op:'skin.lock',id:'woven',bone:'upper',vertices:[0],locked:true});
  s.dispatch({op:'skin.topology',id:'woven',action:'splitFace',triangle:0});
  const old=structuredClone(skin()),form=structuredClone(m.rig.forms.find(f=>f.target===old.target)),n=old.mesh.vertices.length;
  const [x,y,w,h]=cageBounds(old.mesh.vertices),cmd={op:'skin.topology',id:'woven',action:'extend',bounds:[x-9,y-6,w+17,h+12]};
  const preview=s.preview(cmd).model;s.dispatch(cmd);const updated=skin(),mesh=updated.mesh;
  assert.deepEqual(preview.rig,m.rig);assert.deepEqual(mesh.vertices.slice(0,n),old.mesh.vertices);
  assert.deepEqual(mesh.triangles.slice(0,old.mesh.triangles.length),old.mesh.triangles);assert.deepEqual(mesh.refinements,old.mesh.refinements);
  assert.deepEqual(updated.vertexWeights.slice(0,n),old.vertexWeights);assert.deepEqual(cageBounds(mesh.vertices),cmd.bounds);
  const outer=mesh.vertices.findIndex(([u,v])=>u===x-9&&v===y-6);
  assert.ok(outer>=n);assert.ok(updated.weightLocks.upper.includes(outer));assert.deepEqual(updated.vertexWeights[outer],old.vertexWeights[0]);
  const after=m.rig.forms.find(f=>f.id===form.id);
  for(const [i,key] of form.keys.entries())if(key.value.offsets){
    assert.deepEqual(after.keys[i].value.offsets.slice(0,n),key.value.offsets);assert.deepEqual(after.keys[i].value.offsets[outer],key.value.offsets[0]);
  }
  s.dispatch({op:'undo'});assert.deepEqual(skin(),old);s.dispatch({op:'redo'});assert.deepEqual(m.rig,preview.rig);
});

test('one-sided growth stays manifold and malformed, shrinking or unchanged bounds are refused',()=>{
  const mesh=regularCage(-1,3,10,12,3,2),skin={id:'a',target:'a',mesh,weights:{root:1}};
  const grow=bounds=>editTopology(skin,{action:'extend',bounds},[]).skin;
  const onlyRight=grow([-1,3,15,12]);checkCage(onlyRight.mesh);
  assert.equal(onlyRight.mesh.vertices.length-mesh.vertices.length,3);assert.equal(onlyRight.mesh.triangles.length-mesh.triangles.length,4);
  for(const bad of [[-1,3,10,12],[0,3,20,12],[0,0,NaN,4],[1e308,0,1e308,1]])assert.throws(()=>grow(bad));
  const diagonal={...skin,mesh:{vertices:[[0,0],[12,0],[5,8]],triangles:[[0,1,2]]}};
  assert.throws(()=>editTopology(diagonal,{action:'extend',bounds:[-1,-1,20,20]},[]),/非矩形/);
});
