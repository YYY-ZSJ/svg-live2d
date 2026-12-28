import test from 'node:test';
import assert from 'node:assert/strict';
import {regularCage,triangleArea} from './keyforms.mjs';
import {checkCage} from './modeling-check.mjs';
import {refinePositions,checkRefinements,paintRefinements} from './skin-refinement.mjs';
import {materialOverlap} from './material-overlap.mjs';
import {refineOverlay} from './skin-overlay-refinement.mjs';
import {documentSession} from './model.mjs';
import {migrationFixture} from './test_retopology_fixture.mjs';
import {seamFixture,seamRule} from './test_modeling_seam_fixture.mjs';
import {editTopology} from './skin-topology.mjs';
import {planRetopology} from './skin-retopology.mjs';

const quad={vertices:[[0,0],[10,0],[10,10],[0,10]],triangles:[[0,1,2],[0,2,3]]};
const flip={...quad,triangles:[[0,1,3],[1,2,3]]};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);
test('保形加密同时保留新旧对角线，四个角都正确时中点也不漂',()=>{
  const mesh=refineOverlay(quad,flip);
  assert.equal(mesh.vertices.length,5);assert.equal(mesh.triangles.length,4);
  assert.deepEqual(mesh.vertices[4],[5,5]);
  assert.deepEqual(mesh.refinements,[{vertex:4,from:[0,2],weights:[.5,.5]}]);
  const pose=[[0,0],[10,0],[10,18],[0,10]],output=refinePositions(mesh,pose.slice());
  assert.deepEqual(output[4],[5,9]);
  near(materialOverlap(quad,mesh).compare(pose,output).distance,0);
});

test('两套非等分网格和多次加密后，非线性顶点姿态仍沿用旧面的分段映射',()=>{
  const grid=(n,m)=>regularCage(-41,-7.6,107,40,n,m);
  for(const [a,b,c,d] of [[1,1,4,4],[4,2,8,4],[7,5,11,8],[13,9,16,11],[15,22,17,32]]){
    const first=grid(a,b),other=grid(c,d),next=refineOverlay(first,other);
    checkCage(next);checkRefinements(next);
    const pose=first.vertices.map(([x,y])=>[x+y*Math.sin(x*.7),y*Math.cos(x/15)+x]);
    const updated=refinePositions(next,pose.slice()),overlap=materialOverlap(first,next);
    near(overlap.compare(pose,updated).distance,0);
    const paint=paintRefinements(next);
    assert.deepEqual(paint.faces.map(f=>f.t),first.triangles);
    assert.ok(paint.applies(updated));
    updated.at(-1)[1]+=.04;assert.ok(!paint.applies(updated));
    refinePositions(next,updated);
    near(overlap.shared,107*40);
    const coverage=materialOverlap(other,next);
    near(coverage.shared,107*40);
    assert.ok(other.vertices.every(([x,y])=>next.vertices.some(p=>Math.hypot(x-p[0],y-p[1])<1e-8)));
    for(const [i,j,k] of next.triangles)assert.ok(triangleArea(next.vertices[i],next.vertices[j],next.vertices[k])>0);
    if(a===4){
      const twice=refineOverlay(next,grid(3,7));
      checkCage(twice);checkRefinements(twice);
      near(materialOverlap(first,twice).compare(pose,refinePositions(twice,pose.slice())).distance,0);
    }
  }
});
test('保形加密拒绝裁边、补边和自重叠，失败不改原件',()=>{
  for(const size of [9,11])assert.throws(()=>refineOverlay(quad,regularCage(0,0,10,size)),/相同/);
  const overlap={vertices:[...quad.vertices,[1,0],[2,0],[1,1]],triangles:[...quad.triangles,[4,5,6]]};
  assert.throws(()=>refineOverlay(quad,overlap),/自重叠/);
  assert.equal(quad.vertices.length,4);
});

test('保形加密继承已有插值关系、权重锁、固定点与变形轨，可再独立修形',()=>{
  const model=migrationFixture(),session=documentSession(model);
  const skin=()=>model.rig.skins[0];
  session.dispatch({op:'skin.topology',id:'woven',action:'splitFace',triangle:4});
  const old=structuredClone(model.rig),tracks=structuredClone(model.animation);
  const cmd={op:'skin.retopology',id:'woven',mesh:regularCage(-3,-20,107,40,7,5),preserveMotion:true};
  const [r]=planRetopology(model,session.index,cmd).report;
  assert.deepEqual(model.rig,old);
  assert.equal(r.dropped,0);assert.equal(r.maxOffsetError,0);
  assert.ok(r.refined>cmd.mesh.vertices.length);
  session.dispatch(cmd);
  const mesh=skin().mesh,n=old.skins[0].mesh.vertices.length;
  assert.deepEqual(mesh.vertices.slice(0,n),old.skins[0].mesh.vertices);
  assert.deepEqual(mesh.refinements[0],old.skins[0].mesh.refinements[0]);
  assert.deepEqual(skin().foldGuard.pins,old.skins[0].foldGuard.pins);
  assert.deepEqual(skin().weightLocks.upper.filter(i=>i<n),old.skins[0].weightLocks.upper);
  for(const row of [model.animation,model.animation.clips[0]])for(const [,offsets] of row.propertyTracks[0].keys)
    assert.equal(offsets.length,mesh.vertices.length);
  session.dispatch({op:'skin.topology',id:'woven',action:'release',vertex:n});
  assert.ok(!skin().mesh.refinements.some(r=>r.vertex===n));
  session.dispatch({op:'undo'});session.dispatch({op:'undo'});
  assert.deepEqual(model.rig,old);assert.deepEqual(model.animation,tracks);
  session.dispatch({op:'redo'});assert.deepEqual(skin().mesh,mesh);
});

test('带双向 Glue 和锁定的接缝在保形加密后，两片新增相同的材料站点',()=>{
  const m=seamFixture(),s=documentSession(m),[a,b]=m.rig.skins;
  s.dispatch({op:'seam.set',value:{...seamRule,mode:'both',weights:[.2,1,1,1,1,1,1]}});
  const old=structuredClone(m.rig);
  const {skin}=editTopology(a,{action:'splitEdge',edge:[14,15],t:.25},[]);
  s.dispatch({op:'skin.retopology',id:a.id,mesh:skin.mesh,preserveMotion:true});
  const [rule]=m.rig.sharedEdges;
  assert.equal(rule.sourceEdge.length,8);assert.equal(rule.targetEdge.length,8);
  assert.equal(rule.sourceEdge[1],a.mesh.vertices.length);assert.equal(rule.targetEdge[1],b.mesh.vertices.length);
  near(rule.weights[1],.4);
  for(const mesh of m.rig.skins.slice(0,2).map(s=>s.mesh)){
    assert.equal(mesh.refinements.length,1);checkCage(mesh);checkRefinements(mesh);
  }
  s.dispatch({op:'undo'});assert.deepEqual(m.rig,old);
});

test('即使其余顶点仍受约束，缺失材料与交错绘序都不得自动合绘',()=>{
  const mesh=refineOverlay(quad,flip);
  mesh.triangles.splice(0,1);
  assert.equal(paintRefinements(mesh),undefined);
  const m=refineOverlay(quad,flip);
  [m.triangles[1],m.triangles[2]]=[m.triangles[2],m.triangles[1]];
  assert.equal(paintRefinements(m),undefined);
});
