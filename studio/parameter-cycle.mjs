import {trackSegment} from './value-curve.mjs';

export function parameterValue(p,v){
  if(!p.repeat)return Math.min(p.max,Math.max(p.min,v));
  if(v>=p.min&&v<=p.max)return v;
  const span=p.max-p.min;
  return p.min+((v-p.min)%span+span)%span;
}

export function parameterDelta(p,to,from){
  const diff=to-from;
  if(!p.repeat)return diff;
  const span=p.max-p.min,d=diff%span;
  return Math.abs(d)>span/2?d-Math.sign(d)*span:d;
}

function interpolate(p,a,b,u){
  if(!p.repeat)return a+(b-a)*u;
  // An explicit min → max pair requests a full revolution. Nearby values take the short way.
  const d=Math.abs(b-a)===p.max-p.min?b-a:parameterDelta(p,b,a);
  return parameterValue(p,a+u*d);
}

export function parameterTrack(p,keys,time,curve,precision){
  const [i,j,u]=trackSegment(keys,time,curve,precision);
  return interpolate(p,keys[i][1],keys[j][1],u);
}

// A capture can have hundreds of channels on the same authored time grid.
// Compare the entire schedule, including curve handles and float precision.
export function bindParameterTracks(model){
  const base={...model.pose},plans=new Map();
  for(const [name,track] of Object.entries(model.animation.tracks??{})){
    const p=model.rig.parameters[name],precision=p.timePrecision;
    if(!Object.hasOwn(base,name))base[name]=0;
    const clock=track.map(k=>[k[0],0,k[2]]);
    const key=JSON.stringify([precision,clock]);
    if(!plans.has(key))plans.set(key,{clock,precision,channels:[]});
    plans.get(key).channels.push({name,p,values:Float64Array.from(track,k=>k[1])});
  }
  const groups=[...plans.values()];
  return time=>{
    const pose={...base};
    for(const {clock,precision,channels} of groups){
      const [i,j,u]=trackSegment(clock,time,'smooth',precision);
      for(const {name,p,values} of channels)pose[name]=parameterValue(p,interpolate(p,values[i],values[j],u));
    }
    return pose;
  };
}
