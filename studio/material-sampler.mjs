import {trackSegment} from './value-curve.mjs';
import {activeLayers} from './motion-layers.mjs';

export const neutralColor=Object.freeze([1,1,1,0,0,0,1]);
export const materialCoefficients=k=>[...(k.multiply??[1,1,1]),...(k.add??[0,0,0]),k.alpha??1];

const mix=(a,b,w)=>a.map((v,i)=>v+w*(b[i]-v));
// Composition is authored order. Clamp color channels once in the SVG filter.
function then(a,b) {
  return [a[0]*b[0],a[1]*b[1],a[2]*b[2],a[3]*b[0]+b[3],a[4]*b[1]+b[4],a[5]*b[2]+b[5],a[6]*b[6]];
}
export function materialTrack(keys){
  const coeff=keys.map(materialCoefficients),ramp=keys.map(k=>[k.at,null,k.curve]);
  return t=>{
    const [i,j,u]=trackSegment(ramp,t,'linear');
    if(!u)return coeff[i];
    if(u===1)return coeff[j];
    const result=mix(coeff[i],coeff[j],u);
    if(u>=0&&u<=1)return result;
    return result.map((v,k)=>k<3?Math.min(4,Math.max(0,v)):Math.min(1,Math.max(k<6?-1:0,v)));
  };
}
function compile(records=[]) {
  return records.map(r=>({target:r.target,parameter:r.parameter,at:materialTrack(r.keys)}));
}
function group(records,t,pose) {
  const result=new Map();
  for(const record of records){
    const v=record.at(pose?pose[record.parameter]:t),prior=result.get(record.target);
    result.set(record.target,prior?then(prior,v):v);
  }
  return result;
}
export function materialSampler(model) {
  const {rig,animation:a}=model,param=compile(rig.materials),master=compile(a.materials);
  const clips=new Map((a.clips??[]).filter(c=>c.materials?.length).map(c=>[c.id,{clip:c,records:compile(c.materials)}]));
  return (pose,context={})=>{
    const result=group(param,0,pose);
    const animated=context.animation&&Number.isFinite(context.time);
    if(!animated&&!context.live?.length)return result;
    const t=context.time,motion=animated?group(master,t):new Map();
    for(const layer of animated?activeLayers(a,t,context.live):context.live){
      const source=clips.get(layer.clip);if(!source)continue;
      const placed=layer;
      for(const [target,value] of group(source.records,placed.local)){
        if(layer.mask&&!layer.mask.has(target))continue;
        const prior=motion.get(target)??neutralColor;
        motion.set(target,layer.mode==='add'?then(prior,mix(neutralColor,value,placed.weight)):mix(prior,value,placed.weight));
      }
    }
    for(const [target,v] of motion)result.set(target,then(result.get(target)??neutralColor,v));
    return result;
  };
}
