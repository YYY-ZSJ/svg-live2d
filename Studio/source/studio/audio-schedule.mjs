import {layerPlacement} from './motion-layers.mjs';
import {audioClip} from './performance-wav.mjs';

export function voicePosition(layer,clip,time,duration) {
    const placed=layerPlacement(layer,clip,time,duration);
    if(!placed||layer.muted)return null;
    const phase=layer.offset+(time-layer.start)*layer.rate;
    if(!layer.loop&&(phase<0||phase>clip.duration||(phase===clip.duration&&layer.rate>0)||(phase===0&&layer.rate<0)))return null;
    const position=layer.rate<0?clip.duration-placed.local:placed.local;
    return {id:layer.id,uri:clip.performance.uri,sha256:clip.performance.sha256,position:layer.loop?position%clip.duration:position,
      clipTime:placed.local,rate:layer.rate,weight:placed.weight*(layer.volume??1),pan:layer.pan??0,loop:layer.loop,duration:clip.duration};
}
export function planVoices(model,time,ahead=0) {
  const {animation}=model,positions=[];
  for(const layer of animation.layers??[]){
    const clip=animation.clips?.find(c=>c.id===layer.clip);
    if(!audioClip(clip))continue;
    const start=Math.max(layer.start,time);
    if(start-time>ahead)continue;
    const v=voicePosition(layer,clip,start,animation.duration);
    if(v)positions.push({v,layer,clip,start,delay:start-time});
  }
  return positions;
}

// The audio clock keeps fading even between drawing frames. Linear intervals
// use one ramp. Approximate the half-cosine in 48 subintervals per fade.
export function scheduleGain(param,plan,when){
  const {layer,clip,v,start}=plan;
  param.setValueAtTime(v.weight,when);
  if(!layer.fadeIn&&!layer.fadeOut)return;
  const knots=new Set([layer.end]);
  const count=layer.fadeCurve==='sine'||clip.mix?48:1;
  for(let i=0;i<=count;i++){
    knots.add(layer.start+layer.fadeIn*i/count);
    knots.add(layer.end-layer.fadeOut*i/count);
  }
  for(const t of [...knots].filter(t=>t>start&&t<=layer.end).sort((a,b)=>a-b)){
    const placed=layerPlacement(layer,clip,t,layer.end);
    param.linearRampToValueAtTime(placed.weight*(layer.volume??1),when+t-start);
  }
}
