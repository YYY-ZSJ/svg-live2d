import {parameterTrack} from './parameter-cycle.mjs';

// Include the queried parameter itself so direct and indirect inputs are checked alike.
export function driverDependencies(rig){
  const sources=new Map((rig.parameterDrivers??[]).map(d=>[d.target,d.source]));
  return function inputs(id){
    const path=new Set();
    for(;id!=null;id=sources.get(id)){
      if(path.has(id))throw Error('参数驱动形成循环 '+id);
      path.add(id);
    }
    return path;
  };
}

function ordered(drivers) {
  const byTarget=new Map(drivers.map(d=>[d.target,d]));
  if(byTarget.size!==drivers.length)throw Error('多个驱动写入同一参数');
  const seen=new Set(),stack=new Set(),out=[];
  function visit(d){
    if(seen.has(d.target))return;
    if(stack.has(d.target))throw Error('参数驱动形成循环 '+d.target);
    stack.add(d.target);
    const parent=byTarget.get(d.source);
    if(parent)visit(parent);
    stack.delete(d.target);seen.add(d.target);out.push(d);
  }
  drivers.forEach(visit);
  return out;
}

export function validateDrivers(model) {
  const {parameters,parameterDrivers=[]}=model.rig;
  if(!Array.isArray(parameterDrivers))throw Error('参数驱动应为数组');
  for(const d of parameterDrivers){
    if(!d||![d.target,d.source].every(id=>Object.hasOwn(parameters,id)))throw Error('参数驱动引用缺失');
    const input=parameters[d.source],output=parameters[d.target];
    if(!Array.isArray(d.keys)||d.keys.length<2)throw Error('参数映射至少需要两个键 '+d.target);
    let previous=-Infinity;
    for(const key of d.keys){
      if(!Array.isArray(key)||key.length<2||key.length>3)throw Error('参数映射键无效');
      const [x,y,ease='linear']=key;
      if(!Number.isFinite(x)||x<=previous||x<input.min||x>input.max||!Number.isFinite(y)||y<output.min||y>output.max)throw Error('映射键超界或未按输入递增 '+d.target);
      if(!['linear','smooth','step'].includes(ease)&&!(Array.isArray(ease)&&ease.length===4&&ease.every(v=>Number.isFinite(v)&&v>=0&&v<=1)))throw Error('参数映射插值无效');
      previous=x;
    }
    const owners=[model.animation,...(model.animation.clips??[])];
    if(owners.some(owner=>Object.hasOwn(owner.tracks,d.target)))throw Error('目标参数已有动画轨道，请先移除轨道或参数驱动 '+d.target);
  }
  ordered(parameterDrivers);
}

export function resolveDrivers(rig,pose) {
  if(!rig.parameterDrivers?.length)return pose;
  const out={...pose};
  for(const d of ordered(rig.parameterDrivers))out[d.target]=parameterTrack(rig.parameters[d.target],d.keys,out[d.source], 'linear');
  return out;
}
