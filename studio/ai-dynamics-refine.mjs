import {evaluateFrames} from './capture-timeline.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {orderedBones} from './skeleton.mjs';
import {outfitActivation} from './outfit-activation.mjs';

// Final poses run after IK and dynamics. Their children still inherit the
// displayed transform, so a short frozen handle can amplify a long tip's error.
export function observedBones(rig,bones){
  const active=outfitActivation(rig).bones,ids=new Set(bones);
  for(const b of orderedBones(rig.bones))if(active.has(b.id)&&ids.has(b.parent))ids.add(b.id);
  return [...ids];
}

// A path tangent can jump without any authored clock key. Refine only the
// intervals implicated by actual replay. A final replay always checks the result.
const maxPasses=24,maxAdded=4096,minWidth=1e-9;

function deviation(bones,a,b,mid){
  let error=0;
  for(const {id,length} of bones){
    const u=a.bones[id],v=b.bones[id];
    const expected=mid?u.map((x,i)=>(x+v[i])/2):u;
    error=Math.max(error,boneDeviation(expected,mid?.bones[id]??v,length));
  }
  return error;
}

function probeAxes(model,{bones,space}){
  const ids=new Set(bones);
  const ordered=orderedBones(model.rig.bones).filter(b=>ids.has(b.id));
  const lengths=new Map(ordered.map(b=>[b.id,b.length]));
  // A carrier's tangent can jump while inertia keeps a descendant's world
  // trajectory smooth. The local key must compensate across the entire limb.
  if(space==='local')for(const b of ordered.reverse()){
    if(!b.parent)continue;
    const reach=Math.hypot(b.x,b.y)+lengths.get(b.id);
    lengths.set(b.parent,Math.max(lengths.get(b.parent)??0,reach));
  }
  return Array.from(lengths,([id,length])=>({id,length}));
}

export function refineBakeInPlace(model,options,frames,indices){
  const bones=probeAxes(model,options);
  const extra=[],threshold=options.tolerance/4;
  let spans=indices.map(i=>[frames[i],frames[i+1]]),cuts=0;
  for(let pass=0;spans.length&&pass<maxPasses;pass++){
    if(spans.length>maxAdded-extra.length)break;
    const grid=spans.map(([a,b])=>({time:(a.time+b.time)/2}));
    const todo=[];
    let i=0;
    for(const {time,skeleton,projection} of evaluateFrames(model,grid,options)){
      const [a,b]=spans[i++];
      const middle={time,bones:Object.fromEntries(skeleton.solvedWorld),projection};
      if(pass&&deviation(bones,a,b,middle)<=threshold)continue;
      if(time===a.time||time===b.time)continue;
      if(b.time-a.time<=minWidth){
        const left=deviation(bones,a,middle),right=deviation(bones,middle,b);
        // Distinct slider keys can compress a continuous arc into only a
        // few doubles. Only hold when one side really matches the midpoint.
        if(!options.extraBoundaries||Math.min(left,right)<=threshold){
          a.hold=left<right?'step':'inverseStep';
          cuts++;continue;
        }
      }
      extra.push(middle);
      // A tangent jump and the carrier's translation can cancel at either
      // endpoint. Probe each half before deciding that the interval is flat.
      todo.push([a,middle],[middle,b]);
    }
    spans=todo;
  }
  frames.push(...extra);frames.sort((a,b)=>a.time-b.time);
  return {added:extra.length,cuts,limited:spans.length>0};
}

// Tighten the recorded keys only if replay actually moves a follower past
// tolerance. No new track is written for that follower. A final zero-budget
// retry distinguishes reduction error from a pose the clip cannot express.
export function fitReplay(source,options,frames,trial,precision){
  const {tolerance}=options;
  let budget=tolerance,result=trial(budget);
  if(result.proof.maxError<=tolerance+precision||tolerance<=precision)return result;
  const {maxError:initialError,worst}=result.proof;
  const refinement={initialError,added:0,cuts:0};
  if(result.budget!==undefined){
    refinement.initialWorst=worst;
    // Keep half the estimate for interpolation and changing lever arms.
    budget=result.budget/2;
    result=trial(budget);
  }
  if(result.indices.length){
    const update=refineBakeInPlace(source,options,frames,result.indices);
    if(update.limited)throw Error('超过局部补采上限，请缩短烘焙区间或检查导向路径');
    refinement.added=update.added;refinement.cuts=update.cuts;
    result=trial(budget);
  }
  if(budget>0&&result.budget!==undefined){
    budget=0;
    result=trial(budget);
  }
  if(budget!==tolerance)refinement.boneTolerance=+budget.toPrecision(7);
  return {...result,refinement};
}
