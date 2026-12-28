import {reductionShare} from './bake-grid.mjs';
import {projectionRest} from './bone-projection.mjs';
import {scalarKeys} from './key-reduction.mjs';
import {boneTracks} from './pose-bake.mjs';

export function recordedTargets({rig},frames){
  if(!Array.isArray(frames)||frames.length<2)throw Error('至少需要两帧录制数据');
  const first=frames[0],unknown=[];
  function match(data,known){
    const ids=[];
    for(const id of Object.keys(data??{})){
      if(known.has(id))ids.push(id);else unknown.push(id);
    }
    return ids;
  }
  const names=list=>new Set((list??[]).map(r=>r.id));
  return {channels:match(first?.pose,new Set(Object.keys(rig.parameters))),
    bones:match(first?.bones,names(rig.bones)),springs:match(first?.physics,names(rig.physics)),unknown};
}

export function recordedClip(model,{id,label,frames,channels=[],bones=[],springs=[],space='world',tolerance=0,boneTolerance=tolerance,protectChanges=false}){
  if(model.animation.clips?.some(c=>c.id===id))throw Error('录制需要新的片段 ID');
  if(!Array.isArray(frames)||frames.length<2||!Number.isFinite(tolerance)||tolerance<0)throw Error('至少录制两帧，误差上限应为非负数');
  if(![channels,bones,springs].every(Array.isArray)||!channels.length&&!bones.length&&!springs.length||
      channels.some(c=>!Object.hasOwn(model.rig.parameters,c)))throw Error('请选择要保留的参数、骨骼或惯性');
  if(!Number.isFinite(boneTolerance)||boneTolerance<0)throw Error('骨端误差上限需要非负数');
  if(frames.some(f=>f.hold!==undefined&&!['step','inverseStep'].includes(f.hold)))throw Error('录制帧保持方式无效');
  if(protectChanges){tolerance*=reductionShare;boneTolerance*=reductionShare;}
  const start=frames[0].time;
  if(frames.some((f,i)=>!Number.isFinite(f.time)||(i>0&&f.time<=frames[i-1].time)))throw Error('录制时间必须递增');
  const tracks=Object.fromEntries([...new Set(channels)].map(name=>{
    const param=model.rig.parameters[name],{min,max}=param;
    const keys=scalarKeys(frames,f=>{
      const value=f.pose?.[name];
      if(!Number.isFinite(value)||value<min||value>max)
        throw Object.assign(Error('录制帧缺失或越界 '+name),{frameIndex:frames.indexOf(f)});
      return value;
    },tolerance,param);
    return [name,keys];
  }));
  const propertyTracks=boneTracks(model,frames,bones,space,boneTolerance);
  if(frames.some(f=>f.projection))for(const target of new Set(bones)){
    for(const [channel,rest] of Object.entries(projectionRest)){
      if(!frames.some(f=>f.projection?.[target]?.[channel]!==undefined))continue;
      const keys=scalarKeys(frames,f=>f.projection?.[target]?.[channel]??rest,0);
      propertyTracks.push({kind:'projection',id:'projection-'+channel+'-'+target,target,channel,keys});
    }
  }
  for(const target of new Set(springs)){
    if(!model.rig.physics?.some(s=>s.id===target))throw Error('未找到惯性目标 '+target);
    const keys=scalarKeys(frames,f=>{
      const v=f.physics?.[target];
      if(!Number.isFinite(v))throw Error('缺少独立 SVG 惯性录制帧 '+target);
      return v;
    },tolerance);
    propertyTracks.push({kind:'spring',id:'spring-'+target,target,channel:'offset',keys});
  }
  return {op:'motion-clip',id,label:label??id,tracks,duration:frames.at(-1).time-start,baked:true,
    ...(propertyTracks.length?{propertyTracks}:{})};
}
