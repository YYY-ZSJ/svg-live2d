import {parameterTrack} from './parameter-cycle.mjs';

// Split at the largest measured deviation until all samples fit the requested error.
export function reduceFrames(keys,tolerance,deviation,frames){
  const last=keys.length-1,keep=new Set([0,last]),pending=[];
  let start=0;
  for(let i=0;i<last;i++)if(frames[i].hold){
    pending.push([start,i]);keep.add(i);keep.add(i+1);start=i+1;
  }
  pending.push([start,last]);
  while(pending.length){
    const [i,j]=pending.pop();
    let worst=tolerance,split;
    for(let k=i+1;k<j;k++){
      const error=deviation(i,j,k);
      if(error>worst){worst=error;split=k;}
    }
    if(split!==undefined){
      keep.add(split);pending.push([i,split],[split,j]);
    }
  }
  return keys.filter((_,i)=>keep.has(i));
}

export function scalarKeys(frames,get,tolerance,parameter){
  const keys=frames.map(f=>[f.time-frames[0].time,get(f),f.hold??'linear']);
  return reduceFrames(keys,tolerance,(i,j,k)=>{
    const [a,u]=keys[i],[b,v]=keys[j],[x,y]=keys[k];
    // The playback path may wrap angles or quantize authored key times.
    if(parameter?.repeat||parameter?.timePrecision==='float32')
      return Math.abs(y-parameterTrack(parameter,[keys[i],keys[j]],x,'linear',parameter.timePrecision));
    return Math.abs(y-(u+(v-u)*(x-a)/(b-a)));
  },frames);
}
