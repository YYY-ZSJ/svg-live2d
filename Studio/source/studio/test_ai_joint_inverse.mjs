import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {planEdits} from './ai-edit.mjs';
import {checkWeights} from './ai-weights.mjs';
import {jointReview} from './ai-weights-joint.mjs';
import {materialSamples} from './ai-weights-plan.mjs';
import {inverseSurfaceMap,inverseTolerance} from './exposure-mesh.mjs';
import {materialOverlap} from './material-overlap.mjs';
import {simpleDiskBoundary} from './mesh-bezier.mjs';
import {regularCage} from './keyforms.mjs';
import {at,unit} from './geometry.mjs';
import {elbowHold} from './examples/elbow-hold.mjs';

const weights=(span,strict=true)=>({joint:{id:'woven',span},fps:60,strict});
const copy=m=>JSON.parse(JSON.stringify(m));
const plan=(s,span,strict)=>planEdits(s,{weights:weights(span,strict)});
const inverseError=e=>e.at==='weights.joint.span'&&/新增材料反算失败/.test(e.message);

// Compare the fast disk test against the full inverse on each independent layer.
function proof(model){
  const sample=materialSamples(model,new Set(['woven','lining','trim']));
  const [cloth,...layers]=sample(0).map(r=>r.skin.mesh);
  assert.deepEqual([cloth,...layers].map(m=>m.triangles.length),[80,240,320]);
  const common=layers.map(mesh=>materialOverlap(cloth,mesh));
  let distance=0;
  const failures=[];
  for(let i=0;i<=180;i++){
    const time=i/60,rows=sample(time);
    const points=rows.map(({state})=>state.points.map(p=>at(state.base,p)));
    for(const [j,{skin:{mesh}}] of rows.entries()){
      if(j)distance=Math.max(distance,common[j-1].compare(points[0],points[j]).distance);
      try{inverseSurfaceMap({source:mesh.vertices,triangles:mesh.triangles,svg:points[j]});}
      catch(error){
        assert.equal(j,0,'金线和缝线没有自交');
        failures.push({time,faces:error.faces});
      }
    }
  }
  return {failures,distance};
}

test('极限屈肘 · 单面面积达标仍可同片相交，逐帧定位并保留分步返修',()=>{
  const s=documentSession(elbowHold()),original=copy(s.model);
  assert.throws(()=>plan(s,24),e=>inverseError(e)&&/0.9 秒.*62、75/.test(e.message));
  const bad=plan(s,24,false),summary=bad.preview.weights.joint.after;
  assert.equal(summary.unresolved,0);assert.equal(summary.folds,0);
  assert.deepEqual(summary.inverse,{count:23,added:23,time:.9,faces:[62,75]});
  assert.deepEqual(copy(s.model),original);
  s.dispatch(bad.command);
  const broken=copy(s.model),measured=proof(broken);
  assert.equal(measured.failures.length,23);
  assert.deepEqual(measured.failures[0],{time:.9,faces:[62,75]});
  assert.ok(measured.distance>17);
  assert.throws(()=>plan(s,18),inverseError);
  const partial=plan(s,28);
  assert.equal(partial.preview.weights.joint.after.inverse.count,10);
  assert.equal(partial.preview.weights.joint.after.inverse.added,undefined);
  s.dispatch(partial.command);
  const repair=plan(s,42);
  assert.equal(repair.preview.weights.joint.before.inverse.count,10);
  assert.equal(repair.preview.weights.joint.after.inverse,undefined);
  const prior=copy(s.model);
  s.dispatch(repair.command);
  const reopened=documentSession(copy(s.model)),ok=proof(reopened.model);
  assert.equal(ok.failures.length,0);assert.ok(ok.distance<1e-9);
  assert.deepEqual(reopened.model.rig,original.rig);
  assert.deepEqual(reopened.model.animation,original.animation);
  reopened.dispatch({op:'undo'});assert.deepEqual(reopened.model.rig,prior.rig);
  reopened.dispatch({op:'redo'});assert.deepEqual(reopened.model.rig,original.rig);
});

test('严格回放 · 总数相同也不能把交叠移到旧稿正常的时刻',()=>{
  const s=documentSession(elbowHold());
  s.dispatch(plan(s,24,false).command);
  const repair=plan(s,28);
  s.dispatch(repair.command);
  const model=copy(s.model),preview=repair.preview.weights;
  assert.equal(checkWeights(model,weights(28),preview).inverse.count,10);
  model.animation.tracks.bend[1][0]=.75;
  const shifted=checkWeights(model,weights(28,false),preview).inverse;
  assert.equal(shifted.count,10);assert.equal(shifted.time,.7);assert.ok(shifted.added>0);
  assert.throws(()=>checkWeights(model,weights(28),preview),inverseError);
});

test('独立岛与换面 · 仅在当前已绘制网格内比较，不横跨不同层',()=>{
  const vertices=[[0,0],[1,0],[0,1],[3,0],[4,0],[3,1]];
  const skin={id:'band',target:'band',mesh:{vertices,triangles:[[0,1,2],[3,4,5]]}};
  const state={base:unit,points:vertices};
  const review=jointReview(skin,[]);
  const frame=time=>review.inspect([{skin,state},{skin:{...skin,id:'other'},state}],time,{folded:{}});
  frame(0);
  state.points=vertices.slice(0,3).concat(vertices.slice(0,3));
  state.hidden=true;frame(.2);
  state.hidden=false;state.alpha=0;frame(.4);
  state.alpha=1;state.plane={edgeOn:true};frame(.6);
  assert.equal(review.summary(),undefined);
  state.plane=null;frame(.8);
  assert.deepEqual(review.summary().inverse,{time:.8,faces:[0,1],count:1,added:1});
});

test('一圈袖带 · 近接触保留反算容差、镜像和旧版绘制默认值',()=>{
  const mesh=regularCage(0,0,8,1,8,1),skin={id:'rim',target:'rim',mesh};
  const circle=gap=>mesh.vertices.map(([x,y])=>{
    const a=x/8*(Math.PI*2-gap);
    return [Math.cos(a)*(3-y),Math.sin(a)*(3-y)];
  });
  assert.equal(simpleDiskBoundary(mesh)(circle(1e-9)),true);
  assert.equal(simpleDiskBoundary(mesh,inverseTolerance)(circle(1e-9)),false);
  for(const gap of [1e-6,1e-9,0,-1e-4])for(const base of [unit,[-1,0,0,1,20,0]]){
    const points=circle(gap),review=jointReview(skin);
    review.inspect([{skin,state:{base,points}}],1,{folded:{}});
    const actual=review.summary()?.inverse;
    if(gap===1e-6)assert.equal(actual,undefined);
    else{
      assert.equal(actual.time,1);
      assert.throws(()=>inverseSurfaceMap({triangles:mesh.triangles,source:mesh.vertices,svg:points.map(p=>at(base,p))}),
        e=>{assert.deepEqual(e.faces,actual.faces);return true;});
    }
  }
});
