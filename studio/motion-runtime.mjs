import {sampleTrack} from './value-curve.mjs';
import {activeLayers} from './motion-layers.mjs';
export {activeLayers,layerPlacement} from './motion-layers.mjs';
import {mixedChannel} from './motion-channel-mix.mjs';
import {parameterValue,parameterTrack,parameterDelta} from './parameter-cycle.mjs';
import {pendulumOutputIds} from './pendulum-planar.mjs';
import {bindParameterSliders} from './animation-slider.mjs';
import {bindPendulums} from './pendulums.mjs';
import {resolveDrivers} from './parameter-drivers.mjs';
export {sampleTrack} from './value-curve.mjs';
// Unqualified tracks form the master timeline, including those in version 1 documents.
const clampTime = (t, duration) => Math.max(0, Math.min(t, duration));
export function playbackTime(model, seconds) {
  if (!Number.isFinite(seconds)) throw Error('时间必须是有限数值');
  const {duration,loop=true}=model.animation;
  const elapsed=Math.max(0,seconds);
  return loop ? {time:elapsed%duration,ended:false} : {time:clampTime(elapsed,duration),ended:elapsed>=duration};
}

function applyParameterLayer(rig,pose,clip,layer,locked){
  const {local,weight}=layer;
  for (const [name,keys] of Object.entries(clip.tracks)) {
    if(locked?.has(name)||layer.mask&&!layer.mask.has(name))continue;
    const param=rig.parameters[name],rule=clip.mix?.channels[name];
    const value=rule&&rule.mode!=='override'?sampleTrack(keys,local):parameterTrack(param,keys,local,'smooth',param.timePrecision);
    const rest=param.default??Math.max(param.min,Math.min(0,param.max)), base=pose[name]??rest;
    const mixed=rule?mixedChannel(clip,layer,rule,value,base,rest,param):
      base+weight*parameterDelta(param,value,layer.mode==='add'?rest:base);
    pose[name]=parameterValue(param,mixed);
  }
}

export function sampleAuthoredMotion(model, seconds,live,master) {
  if (!Number.isFinite(seconds)) throw Error('时间无效');
  const anim=model.animation,t=clampTime(seconds,anim.duration);
  const pose=master?master(t):{...model.pose};
  if(!master)for (const [name,keys] of Object.entries(anim.tracks)) {
    const p=model.rig.parameters[name];
    pose[name]=parameterValue(p,parameterTrack(p,keys,t,'smooth',p.timePrecision));
  }
  for(const layer of activeLayers(anim,t,live))applyParameterLayer(model.rig,pose,anim.clips.find(c=>c.id===layer.clip),layer);
  return pose;
}

function bakedParameters(animation,baked,context){
  if(!baked.size)return;
  const layers=context.animation?activeLayers(animation,context.time,context.live):context.live??[];
  const locked=new Set();
  for(const active of layers){
    const take=baked.get(active.clip);
    if(!take||active.weight<1||active.mode==='add')continue;
    for(const id of Object.keys(take.tracks))if(!active.mask||active.mask.has(id))locked.add(id);
  }
  return locked;
}

function drivenPose(model,baked){
  const {rig,animation}=model;
  const resolve=pose=>resolveDrivers(rig,pose);
  const sliders=bindParameterSliders(model,(out,clip,layer,locked)=>{
    applyParameterLayer(rig,out,clip,layer,locked);
    return resolve(out);
  });
  return sliders?(pose,context={})=>sliders(resolve(pose),context,bakedParameters(animation,baked,context)):resolve;
}

// Omit a layer instance from secondary motion only. Re-evaluate the earlier
// stack, including sliders and later overrides, without changing the artwork.
export function pendulumSource(model){
  const {animation}=model;
  if(!model.rig.pendulums?.length||!animation.layers?.some(l=>l.enabled&&l.drivePendulums===false))return model;
  return {...model,animation:{...animation,layers:animation.layers.filter(l=>l.drivePendulums!==false)}};
}

export function poseEvaluator(model){
  const baked=new Map((model.animation.clips??[]).filter(c=>c.baked===true).map(c=>[c.id,c]));
  const prepare=drivenPose(model,baked);
  if(!model.rig.pendulums?.length)return prepare;
  const source=pendulumSource(model);
  let basePose=model.pose;
  const drive=source===model?prepare:drivenPose(source,baked);
  const apply=bindPendulums(model,t=>drive(sampleAuthoredMotion(source,t),{animation:true,time:t}));
  const outputs=new Set(pendulumOutputIds(model.rig.pendulums));
  return (pose,context)=>{
    // A pose-only edit keeps the mounted drawing but replaces model.pose.
    if(context.animation&&model.pose!==basePose){
      basePose=model.pose;
      if(source!==model)source.pose=basePose;
      context={...context,resetPhysics:true};
    }
    const result={...prepare(pose,context)};
    if(context.animation&&source!==model){
      const values=context.pendulumPose??sampleAuthoredMotion(source,context.time,context.live);
      apply(result,context,{...drive(values,context)});
    }else apply(result,context);
    if(context.animation&&baked.size)for(const layer of activeLayers(model.animation,context.time,context.live)){
      const clip=baked.get(layer.clip);
      if(!clip)continue;
      for(const name of outputs){
        if(!clip.tracks[name]||layer.mask&&!layer.mask.has(name))continue;
        const param=model.rig.parameters[name],value=sampleTrack(clip.tracks[name],layer.local);
        const base=layer.mode==='add'?param.default??0:result[name];
        result[name]=Math.min(param.max,Math.max(param.min,result[name]+layer.weight*(value-base)));
      }
    }
    return resolveDrivers(model.rig,result);
  };
}

export function sampleMotion(model,seconds) {
  return poseEvaluator(model)(sampleAuthoredMotion(model,seconds),{time:seconds,animation:true});
}
