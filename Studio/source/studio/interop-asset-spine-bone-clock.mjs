import {bakeGrid,crossing} from './bake-grid.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {neighbor64,shiftedClock} from './interop-asset-spine-clock.mjs';
import {boneTiming} from './bake-bone-scope.mjs';
import {sliderClock} from './bake-slider-clock.mjs';
import {boneIssue} from './interop-asset-spine-bone-plan.mjs';
import {pathCuts} from './interop-asset-spine-bone-path.mjs';
import {bakeIssue} from './interop-asset-bake-plan.mjs';

const maxFrames=65534,maxScalars=4*1024*1024;

function checkBasis(id,m,sign,t){
  const det=m[0]*m[3]-m[1]*m[2];
  if(!Number.isFinite(det)||Math.abs(det)<1e-9||sign&&Math.sign(det)!==sign)
    throw boneIssue(id+' 在 '+t+' 秒的世界矩阵折叠或翻面','请保留分轴投影直轨，或在翻转前后分段交接');
  return Math.sign(det);
}

function capture(model,plan,{fps=30,snapSteps},report){
  const bones=[...plan.targets],ids=[...bones,...plan.parents];
  const maxSamples=Math.min(maxFrames,Math.floor(maxScalars/(6*ids.length)));
  const range={from:0,to:model.animation.duration,fps,bones,protectChanges:true,singleTime:true,maxSamples};
  const merged=[],signs=new Map(),sliderCuts=new Set();
  const source=boneTiming(model,plan.affected,boneIssue),extraBoundaries=sliderClock(model,source,report,boneIssue,sliderCuts);
  const grid=bakeGrid(source,{...range,extraBoundaries,onMerged:t=>merged.push(t)});
  function record({time,hold,skeleton,pathCut}){
    const states=Object.create(null);
    for(const id of ids){
      const m=skeleton.world.get(id);
      signs.set(id,checkBasis(id,m,signs.get(id),time));
      states[id]=m;
    }
    return {time,hold,pathCut,sliderCut:sliderCuts.has(time),bones:states};
  }
  const frames=Array.from(evaluateFrames(model,grid,{bones}),record);
  if(snapSteps){
    const cuts=pathCuts(model,plan,frames,merged,report);
    if(frames.length+2*cuts.length>maxSamples)throw boneIssue('路径急转补采超过 '+maxSamples+' 个点','请拆分动作或减少同时合入的骨');
    if(cuts.length){
      const extra=cuts.flatMap(({at,prev,id})=>[{time:prev,hold:'step'},{time:at,pathCut:id}]);
      for(const f of evaluateFrames(model,extra,{bones}))frames.push(record(f));
      frames.sort((a,b)=>a.time-b.time);
    }
  }
  return {frames,merged};
}

// Sample the neighboring double and the short local-clock plateau together,
// so a long physical take does not restart its simulation for every cut.
function* guardTimes(frames,pad){
  for(const [i,f] of frames.entries())if(f.hold){
    const reverse=f.hold==='inverseStep',next=frames[i+1];
    const one=neighbor64(reverse?f.time:next.time,reverse?1:-1);
    const far=reverse?Math.min(next.time,f.time+pad):Math.max(f.time,next.time-pad);
    yield {time:Math.min(one,far)};yield {time:Math.max(one,far)};
  }
}

function cutAt(model,bone,first,last,one,far){
  const {id,length}=bone,inverse=first.hold==='inverseStep',epsilon=1e-7;
  const anchor=inverse?first:last,m=anchor.bones[id];
  const gap=frame=>boneDeviation(m,frame.skeleton.world.get(id),length);
  if(gap(one)>epsilon)return inverse?one.time:anchor.time;
  const size=gap(far);
  if(size<=epsilon)return;
  const read=time=>evaluateFrames(model,[{time}],{bones:[id]}).next().value;
  const at=crossing(Math.min(far.time,anchor.time),Math.max(far.time,anchor.time),
    t=>inverse===(gap(read(t))<size/2));
  if(Math.abs(gap(read(at))-gap(read(neighbor64(at,-1))))>epsilon)return at;
}

function encodeCut(at,first,last,clock){
  const nearest=Math.fround(at),ceil=nearest>=at?nearest:neighbor32(at,1);
  if(first.hold==='step'){
    // A slider crossing is derived from the pose. Never show it one
    // observable tick early unless another baked switch shares the instant.
    const derived=last.pathCut||last.sliderCut&&!clock.shared(at,nearest);
    last.encoded=derived||clock.shared(at,ceil)?ceil:nearest;
    return last.encoded;
  }
  // If no change enters this exact anchor, encode it at the preceding tick.
  // This puts the departure on the very first observable frame after it.
  const shared=first.sliderCut&&nearest>0&&clock.shared(at,nearest);
  first.encoded??=neighbor32(shared?nearest:ceil,-1);
  return neighbor32(first.encoded,1);
}

function verifyCuts(model,plan,frames,clock,snapSteps,report){
  const shifted=shiftedClock(),bones=model.rig.bones.filter(b=>plan.targets.has(b.id));
  let scale=Math.max(1,model.animation.duration);
  for(const l of model.animation.layers??[])scale=Math.max(scale,Math.abs(l.offset/l.rate));
  const probes=evaluateFrames(model,guardTimes(frames,32*Number.EPSILON*scale),{bones});
  for(const [i,first] of frames.entries()){
    if(!first.hold)continue;
    const last=frames[i+1],a=probes.next().value,b=probes.next().value;
    const [one,far]=first.hold==='inverseStep'?[a,b]:[b,a],seen=new Set();
    for(const bone of bones){
      const {id}=bone,at=cutAt(model,bone,first,last,one,far);
      if(at===undefined||seen.has(at))continue;
      seen.add(at);
      const tick=encodeCut(at,first,last,clock);
      clock.checkSwitch(at,tick,{field:'bones',label:'骨「'+id+'」',isolated:!!last.pathCut});
      if(at===tick)continue;
      if(!snapSteps)throw bakeIssue('snapSteps','骨 '+id+' 的切换需从 '+at+' 秒对齐至 '+tick,
        '请显式设 bake.snapSteps:true 核对原时钟误差和事件、绘序切换');
      if(!shifted.add(at,tick))throw boneIssue(id+' 在 '+at+' 秒附近有两个切换共用单精度间隔','请将两个切换分开或在同一时刻生效');
      report.boneSnapped++;
      const delta=Math.abs(tick-at);
      if(delta>report.boneMaxShift)Object.assign(report,{boneMaxShift:delta,boneSourceTime:at,boneSnappedTime:tick,boneShiftTarget:id});
    }
    if(!seen.size)delete first.hold;
  }
  return shifted.outputTime;
}

export function captureBones(model,plan,bake,clock,report){
  try{
    const {frames,merged}=capture(model,plan,bake,report);
    const outputTime=verifyCuts(model,plan,frames,clock,bake.snapSteps,report);
    return {frames,merged,outputTime};
  }catch(e){
    if(e.at)throw e;
    throw boneIssue(e.message,'请核对动作层切换和 fps，缩短主轴或减少同时合入的骨');
  }
}
