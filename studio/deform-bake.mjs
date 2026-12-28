import {bakeGrid,bakeProbes} from './bake-grid.mjs';
import {captureTimeline,evaluateFrames,checkCaptureRange} from './capture-timeline.mjs';
import {recordedClip} from './motion-bake.mjs';
import {propertySampler} from './property-sampler.mjs';
import {deformLayout,packOffsets,deviation,deformKeys} from './deform-bake-keys.mjs';

const maxFrames=65534,maxScalars=8*1024*1024,maxExtra=4096,maxPasses=10;

function* clocked(frames,clock){
  if(!clock){yield* frames;return;}
  for(const f of frames)yield clock.range(f.time)?{...f,raw:f.time,time:Math.fround(f.time)}:f;
}

function distance(layout,original,actual){
  let error=0,target;
  for(const mesh of layout.meshes){
    const d=deviation(mesh,actual,original);
    if(!Number.isFinite(d))throw Error('修形偏移无法回读 '+mesh.target);
    if(d>error){error=d;target=mesh.target;}
  }
  return {error,target};
}

function verifyOriginal(model,plan,layout,frames,sample,clock){
  const peak={rawMaxError:0};
  for(const {time,deforms} of evaluateFrames(model,bakeProbes(frames),{deforms:true})){
    const original=packOffsets(layout,deforms);
    const at=t=>distance(layout,original,packOffsets(layout,sample(t-plan.from).deforms));
    const {error,target}=at(time);
    const worst=error>peak.rawMaxError;
    if(worst)Object.assign(peak,{rawMaxError:error,rawTime:time,rawTarget:target});
    if(error<=plan.tolerance)continue;
    // A third pose existing only at the cut cannot be represented by its two neighbours.
    const restored=clock.range(time)?.find(t=>at(t).error<=plan.tolerance);
    if(restored===undefined)throw Error('主轴 '+time+' 秒的独立修形无法在相邻单精度时刻重现，不能对齐');
    if(worst)Object.assign(peak,{restoredAt:restored,restoredShift:Math.abs(time-restored)});
  }
  return {...clock.report,...peak};
}

function compare(model,plan,layout,frames,rows,capacity,clock){
  const animation={duration:plan.to-plan.from,tracks:{},propertyTracks:rows};
  const sample=propertySampler({...model,animation});
  const peak={maxError:0,checks:0},refine=new Map();
  for(const frame of evaluateFrames(model,clocked(bakeProbes(frames),clock),{deforms:true})){
    const {time,left}=frame;
    const original=packOffsets(layout,frame.deforms),actual=packOffsets(layout,sample(time-plan.from).deforms);
    const {error,target}=distance(layout,original,actual);
    if(error>peak.maxError)Object.assign(peak,{maxError:error,target,time});
    peak.checks++;
    if(error<=plan.tolerance||left===undefined||frames[left].hold)continue;
    if(refine.size<=capacity&&error>(refine.get(left)?.error??0))refine.set(left,{time:frame.raw??time,data:original,error});
  }
  if(clock&&peak.maxError<=plan.tolerance)Object.assign(peak,verifyOriginal(model,plan,layout,frames,sample,clock));
  return {peak,refine};
}

export function bakeDeforms(model,{from=0,to=model.animation.duration,fps=30,deforms,tolerance=.001},{playback,clock}={}){
  checkCaptureRange(model,from,to,fps);
  if(!Number.isFinite(tolerance)||tolerance<=0)throw Error('修形 tolerance 需要正的局部坐标误差上限');
  const plan={from,to,fps,tolerance,deforms},layout=deformLayout(model,plan);
  const maxSamples=Math.min(maxFrames,Math.floor(maxScalars/layout.width));
  const grid=bakeGrid(model,{from,to,fps,maxSamples,protectChanges:true,includeDeform:true,singleTime:!!playback,onCut:clock?.onCut});
  const frames=Array.from(evaluateFrames(model,clocked(grid,clock),{deforms:true}),
    ({time,raw,hold,deforms})=>({time:raw??time,hold,data:packOffsets(layout,deforms)}));
  const originalCount=frames.length,limit=Math.min(maxSamples,frames.length+maxExtra);
  let firstError;
  for(let pass=0;pass<=maxPasses;pass++){
    const propertyTracks=deformKeys(layout,frames,tolerance);
    const checked=playback?playback(propertyTracks):propertyTracks;
    const {peak,refine}=compare(model,plan,layout,frames,checked,limit-frames.length,clock);
    firstError??=peak.maxError;
    if(peak.maxError<=tolerance){
      const keys=checked.reduce((sum,r)=>sum+r.keys.length,0);
      return {propertyTracks,report:{from,to,fps,tolerance,targets:propertyTracks.length,keys,
        samples:frames.length,added:frames.length-originalCount,firstError,...peak}};
    }
    if(!refine.size||frames.length+refine.size>limit||pass===maxPasses)
      throw Error(peak.target+' 在主轴 '+peak.time+' 秒的修形回读误差 '+peak.maxError+' 超过 '+tolerance+
        '，请检查阶跃、时钟精度、时段或 tolerance');
    for(const point of refine.values())frames.push(point);
    frames.sort((a,b)=>a.time-b.time);
  }
}

// Store an independent clip, never a new playing layer: adding it would apply
// the original stack twice. Existing capture options retain their own clock.
export function deformClip(model,cmd){
  const {id,label=id,channels=[],bones=[],springs=[]}=cmd;
  if(cmd.frames!==undefined)throw Error('deforms 需要按工程主轴采样，不接受外部 frames');
  if(model.animation.clips?.some(c=>c.id===id))throw Error('录制需要新的片段 ID');
  if(![channels,bones,springs].every(Array.isArray))throw Error('channels、bones 与 springs 需要数组');
  const {propertyTracks,report}=bakeDeforms(model,{...cmd,tolerance:cmd.deformTolerance??cmd.tolerance});
  const clip=channels.length||bones.length||springs.length?
    recordedClip(model,{...cmd,frames:captureTimeline(model,cmd)}):
    {op:'motion-clip',id,label,tracks:{},duration:report.to-report.from,baked:true};
  return {...clip,propertyTracks:[...clip.propertyTracks??[],...propertyTracks]};
}
