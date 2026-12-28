import {driverDependencies} from './parameter-drivers.mjs';
import {fields,poseValues} from './ai-cues.mjs';
import {sampleMotion} from './motion-runtime.mjs';
import {faceMapping} from './face-response.mjs';
import {sliderInputs,sliderOrder} from './animation-slider.mjs';
import {recordedClip,recordedTargets} from './motion-bake.mjs';

export function trimFrames(frames,from=0,to=Infinity,at='performance.recording'){
  if(!Array.isArray(frames)||frames.length<2)throw Error('需要至少两帧 Studio 录制数据');
  if(!Number.isFinite(from)||from<0||!(to>from)||typeof to!=='number')throw Error('录制裁切需要递增的非负秒数');
  const first=frames[0]?.time;
  for(const [i,frame] of frames.entries())if(!Number.isFinite(frame?.time)||i&&frame.time<=frames[i-1].time)
    throw Object.assign(Error('录制帧时间需要递增'),{at:at+'.frames['+i+']'});
  return from===0&&to===Infinity?frames:frames.filter(f=>f.time-first>=from-1e-9&&f.time-first<=to+1e-9);
}

export function faceChannels(model,available){
  const ids=new Set(Object.values(faceMapping(model.rig.parameters)));
  return available.filter(id=>ids.has(id));
}

export function recordingPlan(model,request){
  const {id='take',frames:source,from,to,start=0,weight=1,fadeIn=0,fadeOut=0,extend=false,...keep}=fields(request,
    ['id','frames','from','to','start','weight','fadeIn','fadeOut','extend','channels','bones','springs','tolerance','boneTolerance','space'],
    'performance.recording');
  if(!Number.isFinite(start)||start<0||typeof extend!=='boolean')throw Error('录制起点或延长选项无效');
  const frames=trimFrames(source,from,to),available=recordedTargets(model,frames);
  if(keep.channels===undefined)keep.channels=faceChannels(model,available.channels);
  else if(keep.channels==='all')keep.channels=available.channels;
  if(!keep.channels?.length&&!keep.bones?.length&&!keep.springs?.length)
    throw Error('没有匹配的头像轨道，请用 channels 选择录制参数');
  let clip;
  try{clip=recordedClip(model,{id,frames,...keep});}
  catch(error){
    if(error.frameIndex!==undefined)error.at='performance.recording.frames['+source.indexOf(frames[error.frameIndex])+']';
    throw error;
  }
  const duration=model.animation.duration,finish=start+clip.duration;
  if(!extend&&finish>duration+1e-9)throw Error('录制超出主轴，可用 from、to 裁切，或明确指定 extend:true');
  const end=extend?finish:Math.min(duration,finish);
  const layer={op:'motion-layer',id,clip:id,start,end,weight,fadeIn,fadeOut};
  const tracks=[...Object.values(clip.tracks),...(clip.propertyTracks??[]).map(t=>t.keys)];
  return {clip,layer,summary:{id,frames:frames.length,tracks:tracks.length,keys:tracks.reduce((n,t)=>n+t.length,0)}};
}

// This is a dependency warning, not a prediction of the size of the response.
function affectedPendulums(model,ids){
  const {rig}=model;
  if(!rig.pendulums?.length)return [];
  const edited=new Set(ids);
  const inputs=driverDependencies(rig);
  function affected(id){
    for(const key of inputs(id))if(edited.has(key))return true;
    return false;
  }
  for(const row of sliderOrder(model)){
    if(row.s.mix===0||!sliderInputs(row).some(affected))continue;
    for(const id of Object.keys(row.clip.tracks))edited.add(id);
  }
  return rig.pendulums.filter(c=>affected(c.input)||affected(c.mixParameter)||
    c.inputs?.some(i=>affected(i.parameter))).map(c=>c.id);
}

const defaultTransition=.08;
export function repairPlan(model,request){
  const {id='repair',from,to:requestedEnd,channels,transition,face,values,drivePendulums=true}=fields(request,
    ['id','from','to','channels','face','values','transition','drivePendulums'],'performance.repair');
  if(typeof drivePendulums!=='boolean')throw Error('drivePendulums 必须是布尔值');
  const duration=model.animation.duration;
  if(!Number.isFinite(from)||from<0||from>=duration||!Number.isFinite(requestedEnd)||requestedEnd<=from||requestedEnd>duration+1e-9)
    throw Error('请用主轴范围内的 from、to 指定两个有效锚点');
  const to=Math.min(requestedEnd,duration);
  const pose=poseValues(model,{face,values}),targets=Object.keys(pose);
  if(channels!==undefined){
    if(targets.length||transition!==undefined)throw Error('桥接只填 channels，指定目标请改用 face 或 values');
    if(!Array.isArray(channels)||!channels.length||new Set(channels).size!==channels.length||
       channels.some(id=>typeof id!=='string'||!Object.hasOwn(model.rig.parameters,id)))
      throw Error('请在 channels 填写不重复的角色参数');
  }else if(!targets.length)throw Error('请用 channels 桥接，或用 face、values 给出修正目标');
  const ids=channels??targets;
  const bound=model.rig.parameterDrivers?.find(d=>ids.includes(d.target));
  if(bound)throw Error(bound.target+' 由 '+bound.source+' 驱动，请直接修补源参数');
  const frames=[{time:from,pose:sampleMotion(model,from)}];
  if(targets.length){
    const half=(to-from)/2,fade=transition===undefined?Math.min(defaultTransition,half):transition;
    if(!Number.isFinite(fade)||fade<=0||fade>half+1e-9)throw Error('transition 需要正秒数，最多为选区的一半');
    frames.push({time:from+Math.min(half,fade),pose});
    if(half-fade>1e-9)frames.push({time:to-fade,pose});
  }
  frames.push({time:to,pose:sampleMotion(model,to)});
  const {clip,layer,summary}=recordingPlan(model,{id,frames,start:from,channels:ids});
  layer.end=to;
  const affected=affectedPendulums(model,ids);
  const patch={id,from,to,channels:ids,keys:summary.keys};
  if(affected.length)patch.pendulums=affected;
  if(!drivePendulums)layer.drivePendulums=patch.drivePendulums=false;
  return {clip,layer,summary:patch};
}
