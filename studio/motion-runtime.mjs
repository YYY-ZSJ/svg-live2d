import {sampleTrack} from './value-curve.mjs';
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

function clipPhase(layer, clip, t) {
  const phase=layer.offset+(t-layer.start)*layer.rate;
  if (!layer.loop) return clampTime(phase,clip.duration);
  if (t===layer.start) return layer.offset;
  const wrapped=((phase%clip.duration)+clip.duration)%clip.duration;
  if (wrapped!==0) return wrapped;
  return (t===layer.end ? layer.rate>0 : layer.rate<0) ? clip.duration : 0;
}

export function layerPlacement(layer,clip,t,duration) {
  if(!layer.enabled||t<layer.start||t>layer.end||(t===layer.end&&t!==duration))return null;
  const fadeIn=layer.fadeIn?(t-layer.start)/layer.fadeIn:1,fadeOut=layer.fadeOut?(layer.end-t)/layer.fadeOut:1;
  return {local:clipPhase(layer,clip,t),weight:layer.weight*Math.min(1,fadeIn,fadeOut)};
}

export function sampleAuthoredMotion(model, seconds) {
  if (!Number.isFinite(seconds)) throw Error('时间无效');
  const anim=model.animation, t=clampTime(seconds,anim.duration), pose={...model.pose};
  for (const [name,keys] of Object.entries(anim.tracks)) pose[name]=sampleTrack(keys,t);
  for (const layer of anim.layers??[]) {
    const clip=anim.clips.find(c=>c.id===layer.clip),placement=layerPlacement(layer,clip,t,anim.duration);
    if(!placement)continue;
    const {local,weight}=placement;
    for (const [name,keys] of Object.entries(clip.tracks)) {
      const param=model.rig.parameters[name], value=sampleTrack(keys,local);
      const rest=param.default??Math.max(param.min,Math.min(0,param.max)), base=pose[name]??rest;
      const mixed=base+weight*(value-(layer.mode==='add' ? rest : base));
      pose[name]=Math.max(param.min,Math.min(param.max,mixed));
    }
  }
  return pose;
}

export function sampleMotion(model,seconds) {
  return resolveDrivers(model.rig,sampleAuthoredMotion(model,seconds));
}
