import test from 'node:test';
import assert from 'node:assert/strict';
import {unit} from './geometry.mjs';
import {collar,clasp} from './example-collar.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {bindForms} from './blend-forms.mjs';
import {resolveDrivers} from './parameter-drivers.mjs';
import {bindSharedEdges} from './skin-shared-edge.mjs';
import {solveGlue} from './skin-glue.mjs';
import {cageBasis} from './skin-surface.mjs';
import {sampleSurface} from './surface-plan.mjs';

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function evaluator(m){
  const {rig}=m,solve=makeSkeleton(rig);
  const records=rig.skins.map(skin=>({id:skin.target,skin,root:unit,rootInverse:unit,forms:bindForms(rig,skin.target),
    basis:cageBasis(skin.mesh),rest:skin.mesh.vertices}));
  bindSharedEdges(rig,new Map(records.map(r=>[r.id,r])));
  return (yaw,pitch)=>{
    const pose=resolveDrivers(rig,{...m.pose,yaw,pitch}),skeleton=solve(pose),report={};
    const frames=new Map(records.map(r=>[r,{base:unit,result:sampleSurface(r,pose,skeleton,unit,{controls:new Map()})}]));
    const sides=()=>records.map((r,i)=>[clasp.sourceEdge,clasp.targetEdge][i].map(v=>frames.get(r).result.posedVertices[v]));
    const before=sides();
    solveGlue(records[0].glue,frames,pose,report);
    for(const {result} of frames.values())assert.deepEqual(result.motion.folds,[]);
    return {before,after:sides(),fasten:pose.fasten,report:report.lapel};
  };
}

test('L05 · 颈片与衣领在俯仰和左右摆头叠加时保留左扣、右侧松开、双侧主导与回中',()=>{
  const m=collar(),sample=evaluator(m),start=sample(0,0),raw=structuredClone(m.rig);
  let max=0,high=0;
  for(let x=-10;x<=10;x++){
    let prev=Infinity;
    for(let y=-30;y<=30;y++){
      const {before,after,fasten,report}=sample(x/10,y/30);
      assert.ok(report.residualErrorPx<1e-8);
      assert.ok(fasten>=0&&fasten<=1);if(y>=0)assert.equal(fasten,1);
      for(let i=0;i<clasp.sourceEdge.length;i++){
        const gap=distance(after[0][i],after[1][i]),initial=distance(before[0][i],before[1][i]);
        const closed=clasp.minimums[i]+fasten*(1-clasp.minimums[i]);
        max=Math.max(max,Math.abs(gap-initial*(1-closed)));
        for(let side=0;side<2;side++){
          const move=distance(before[side][i],after[side][i]),share=[clasp.targetWeights,clasp.sourceWeights][side][i];
          assert.ok(Math.abs(move-initial*closed*share)<1e-8);
        }
        if(i<3||y>=0)assert.ok(gap<1e-8);
      }
      if(y===-30){assert.ok(report.finalGapPx>8);high=Math.max(high,report.finalGapPx);}
      if(x===0&&y<=0)assert.ok(report.finalGapPx<=prev+1e-8);
      prev=report.finalGapPx;
    }
    assert.deepEqual(sample(0,0),start);
  }
  assert.deepEqual(raw,m.rig);
  assert.ok(max<1e-8);console.log({poses:21*61,max,high});
});
