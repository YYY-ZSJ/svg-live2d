import {materialSamples} from './ai-weights-plan.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {poseEvaluator,sampleAuthoredMotion} from './motion-runtime.mjs';
import {propertySampler} from './property-sampler.mjs';
import {restoreSurfacePlan,sampleSurface} from './surface-plan.mjs';
import {protectSurface} from './skin-fold-guard.mjs';
import {at,unit} from './geometry.mjs';
import {sourceGuides} from './skeleton-path-source.mjs';
import {targetInRoot} from './modeling-chain.mjs';
import {applyConstraintKeys} from './animated-constraints.mjs';
import {bindSliders} from './animation-slider.mjs';
import {indexTree} from './document-read.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {projectionOf,protectProjected} from './skin-projection.mjs';

const rounded=n=>+n.toFixed(6);
const maxChecks=129,strictHz=60;
function testTimes(animation,strict){
  const anchors=new Set([0,animation.duration]);
  for(const row of animation.propertyTracks??[])for(const [t] of row.keys)anchors.add(t);
  for(const keys of Object.values(animation.tracks??{}))for(const [t] of keys)anchors.add(t);
  for(const layer of animation.layers??[]){
    if(!layer.enabled)continue;
    const {start,end,fadeIn,fadeOut}=layer;
    anchors.add(start);anchors.add(end);
    anchors.add(Math.min(start+fadeIn,end));anchors.add(Math.max(end-fadeOut,start));
  }
  const ordered=[...anchors].sort((a,b)=>a-b);
  if(ordered.length>maxChecks){
    const times=Array.from({length:maxChecks},(_,i)=>ordered[Math.round(i*(ordered.length-1)/(maxChecks-1))]);
    return {times,limited:true};
  }
  const perInterval=Math.floor((maxChecks-1)/(ordered.length-1)),times=[0];
  for(let i=1;i<ordered.length;i++){
    const a=ordered[i-1],b=ordered[i];
    const density=strict?Math.ceil((b-a)*strictHz):0;
    const steps=Math.min(perInterval,Math.max(4,density));
    for(let j=1;j<steps;j++)times.push(a+(b-a)*j/steps);
    times.push(b);
  }
  return {times};
}

function recordCheck(target,guard,folds,time,check){
  const count=guard?.unresolved.length??folds.length;
  check.prevented+=Math.max(0,(guard?.before??0)-folds.length);
  check.unresolved+=count;
  if(count&&!check.first){
    check.first={time:rounded(time),target,triangle:(guard?.unresolved??folds)[0]};
  }
  if(guard?.maxDisplacement>check.correction)check.correction=guard.maxDisplacement;
}

function checkCoupled(sample,time,check){
  let frame;
  const rows=sample(time,value=>{frame=value;});
  for(const {skin} of rows){
    const id=skin.target??skin.id;
    recordCheck(id,frame.meshes[id]?.guard,frame.folded[id]??[],time,check);
  }
}

function checkMeshes(records,pose,sk,controls,offsets,time,check){
  for(const r of records){
    if(!r.skin.mesh)continue;
    const result=sampleSurface(r,pose,sk,unit,{controls,offsets:offsets[r.skin.id]});
    const plane=sk.projected&&projectionOf(r,sk.projected);
    const guard=plane?protectProjected(r,result,plane):r.guard?protectSurface(r,result):null;
    recordCheck(r.id,guard,result.motion.folds,time,check);
  }
}

function weights(records){
  const used=new Set();
  let vertices=0,maxInfluences=0;
  for(const {skin} of records){
    for(const weights of skin.vertexWeights??[skin.weights]){
      const boneIds=Object.keys(weights).filter(id=>weights[id]>0);
      maxInfluences=Math.max(maxInfluences,boneIds.length);
      for(const id of boneIds)used.add(id);
    }
    vertices+=skin.mesh?.vertices.length??0;
  }
  return {vertices,maxInfluences,weightedBones:used.size};
}

// An all-bones final layer with no running physics can skip the IK pass.
// Its final matrices still have to satisfy the animated target.
function bakedGoal(rig,id,sk,pose,props){
  const raw=rig.constraints?.find(c=>c.id===id&&c.type==='ik');
  if(!raw)return;
  const c=applyConstraintKeys(raw,props.constraints[id]),bone=rig.bones.find(b=>b.id===c.bones.at(-1));
  const tip=at(sk.solvedWorld.get(bone.id),[bone.length,0]);
  const report={pose,modeling:{solvedBones:Object.fromEntries(sk.solvedWorld)}};
  const target=targetInRoot(rig,c,report);
  return {tip,error:Math.hypot(tip[0]-target[0],tip[1]-target[1])};
}

export function checkRig(model,rows,ik,maxError,strict){
  // Select just the newly skinned surfaces. They have no prior mesh links,
  // welds or curve sheets, while the skeleton still solves all its constraints.
  const targets=new Set(rows),rig=model.rig;
  const local={...rig,skins:rig.skins.filter(s=>targets.has(s.target)),curves:[],meshLinks:[],inkBindings:[],sharedEdges:[]};
  if(local.skins.length!==targets.size)throw Error('后续操作移除了新建蒙皮，请检查 rig.targets 和 ops');
  const {entries}=layoutGeometry(model,indexTree(model.source.svg),{ids:[...targets],measure:false});
  const finalRows=rows.map(id=>{
    const root=entries.get(id)?.matrix;
    if(!root)throw Error('无法复核变换 '+id);
    return {id,root};
  });
  const {records,deformers}=restoreSurfacePlan(local,{rows:finalRows});
  const ids=new Set(local.skins.map(s=>s.id));
  const coupled=rig.sharedEdges?.some(s=>ids.has(s.source)||ids.has(s.target));
  const sample=coupled?materialSamples(model,ids):null;
  const solve=animatedSkeleton(model,sourceGuides(model)),properties=propertySampler(model),evaluate=poseEvaluator(model);
  const sliders=bindSliders(model),{times,limited}=testTimes(model.animation,strict);
  const check={samples:times.length,maxError:0,prevented:0,unresolved:0,correction:0};
  for(const time of times){
    if(sample){checkCoupled(sample,time,check);if(!ik)continue;}
    const context={animation:true,time},pose=evaluate(sampleAuthoredMotion(model,time),context);
    const props=properties(time,sliders(pose,context).live),skeleton=solve(pose,props,context);
    if(ik){
      const hit=skeleton.ik[ik.id]?.final??bakedGoal(rig,ik.id,skeleton,pose,props);
      if(!hit||!Number.isFinite(hit.error))throw Error('未取得 IK 末端诊断 '+ik.id);
      if(hit.error>check.maxError){
        check.maxError=hit.error;
        if(hit.error>maxError+1e-8)check.miss={time:rounded(time),tip:hit.tip.map(rounded)};
      }
    }
    if(!sample)checkMeshes(records,pose,skeleton,deformers.solve(pose),props.deforms,time,check);
  }
  check.ok=!limited&&!check.unresolved&&check.maxError<=maxError+1e-8;
  check.maxError=rounded(check.maxError);check.correction=rounded(check.correction);
  if(check.unresolved)check.hint='调整首个问题部件的 grid 或权重，启用 guard，或缩小弯曲幅度';
  else if(limited){check.limited=true;check.hint='主轴关键时刻超过 '+maxChecks+' 个，已抽查，请分段复核';}
  else if(!check.ok)check.hint='检查目标距离、mix 和 softness，必要时启用 ik.stretch';
  return {...weights(records),check};
}
