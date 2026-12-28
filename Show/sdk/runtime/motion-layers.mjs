import {sineFade} from './motion-channel-mix.mjs';

export function clipPhase(layer, clip, t) {
  const phase=layer.offset+(t-layer.start)*layer.rate;
  if (!layer.loop) return Math.max(0,Math.min(phase,clip.duration));
  if (t===layer.start) return layer.offset;
  // Adding a whole period to a positive remainder can shift an exact step
  // by one representable time. A tiny negative remainder may round up to D.
  const remainder=phase%clip.duration;
  const wrapped=remainder<0?remainder+clip.duration:remainder;
  if (wrapped!==0&&wrapped!==clip.duration) return wrapped;
  return (t===layer.end ? layer.rate>0 : layer.rate<0) ? clip.duration : 0;
}

export function layerPlacement(layer,clip,t,duration) {
  if(!layer.enabled||t<layer.start||t>layer.end||(t===layer.end&&t!==duration))return null;
  if(clip.mix){
    const {weight,fadeIn,fadeOut}=layer,age=t-layer.start,left=layer.end-t;
    return {local:clipPhase(layer,clip,t),weight:weight*sineFade(age,fadeIn)*sineFade(left,fadeOut),
      timing:{age,left,weight,fadeIn,fadeOut}};
  }
  const fadeIn=layer.fadeIn?(t-layer.start)/layer.fadeIn:1,fadeOut=layer.fadeOut?(layer.end-t)/layer.fadeOut:1;
  const fraction=Math.min(1,fadeIn,fadeOut);
  return {local:clipPhase(layer,clip,t),weight:layer.weight*(layer.fadeCurve==='sine'?(1-Math.cos(Math.PI*fraction))/2:fraction)};
}

export function* activeLayers(animation,t,live=[]){
  for(const layer of animation.layers??[]){
    const clip=animation.clips.find(c=>c.id===layer.clip);
    const placed=layerPlacement(layer,clip,t,animation.duration);
    if(placed)yield {...placed,clip:clip.id,mode:layer.mode};
  }
  yield* live;
}
