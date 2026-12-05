// Unqualified tracks form the master timeline, including those in version 1 documents.
const clampTime = (t, duration) => Math.max(0, Math.min(t, duration));
const bezierAt = (p, a, b) => 3 * (1-p) * p * ((1-p)*a + p*b) + p*p*p;

function ease(t, curve) {
  if (curve === 'step') return 0;
  if (curve === 'linear') return t;
  if (!Array.isArray(curve)) return t*t*(3-2*t);
  const [x1,y1,x2,y2] = curve;
  let lo=0, hi=1;
  // Solve x(u)=t before evaluating the y coordinate of the same Bézier.
  for (let i=0; i<32; i++) {
    const u=(lo+hi)/2;
    if (bezierAt(u,x1,x2)<t) lo=u; else hi=u;
  }
  return bezierAt((lo+hi)/2,y1,y2);
}

export function sampleTrack(keys, t) {
  let lo=0, hi=keys.length-1;
  if (t<=keys[lo][0]) return keys[lo][1];
  if (t>=keys[hi][0]) return keys[hi][1];
  while (lo+1<hi) {
    const mid=(lo+hi)>>>1;
    if (keys[mid][0]<=t) lo=mid; else hi=mid;
  }
  const [start,value,curve]=keys[lo], [end,next]=keys[hi];
  if (start===t) return value;
  return value+(next-value)*ease((t-start)/(end-start),curve);
}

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

export function sampleMotion(model, seconds) {
  if (!Number.isFinite(seconds)) throw Error('时间无效');
  const anim=model.animation, t=clampTime(seconds,anim.duration), pose={...model.pose};
  for (const [name,keys] of Object.entries(anim.tracks)) pose[name]=sampleTrack(keys,t);
  for (const layer of anim.layers??[]) {
    if (!layer.enabled || t<layer.start || t>layer.end || (t===layer.end && t!==anim.duration)) continue;
    const clip=anim.clips.find(c=>c.id===layer.clip), local=clipPhase(layer,clip,t);
    const fadeIn=layer.fadeIn ? (t-layer.start)/layer.fadeIn : 1;
    const fadeOut=layer.fadeOut ? (layer.end-t)/layer.fadeOut : 1;
    const weight=layer.weight*Math.min(1,fadeIn,fadeOut);
    for (const [name,keys] of Object.entries(clip.tracks)) {
      const param=model.rig.parameters[name], value=sampleTrack(keys,local);
      const rest=param.default??Math.max(param.min,Math.min(0,param.max)), base=pose[name]??rest;
      const mixed=base+weight*(value-(layer.mode==='add' ? rest : base));
      pose[name]=Math.max(param.min,Math.min(param.max,mixed));
    }
  }
  return pose;
}
