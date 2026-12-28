import {trackSegment,sampleTrack} from './value-curve.mjs';
import {neighbor32,forwardSteps} from './interop-spine-tracks.mjs';

// The 4.2 format groups channels with different key times. If only one component
// jumps, hold it up to the last representable time before the next frame.
export function componentFrames(tracks,frame){
  const times=new Set();
  for(const row of tracks)for(const [i,[t,,curve]] of row.keys.entries()){
    times.add(t);
    const next=row.keys[i+1]?.[0];
    if(next==null||!curve||curve==='linear'||curve==='step')continue;
    const segments=32;
    for(let j=1;j<segments;j++)times.add(t+(next-t)*j/segments);
  }
  const clock=[...times].sort((a,b)=>a-b),frames=[];
  for(const [i,t] of clock.entries()){
    const a=frame(t),next=clock[i+1];
    frames.push(a);
    if(next===undefined)continue;
    let jumped=false,moving=false;
    for(const {keys,discrete} of tracks){
      if(discrete)continue;
      if(t<keys[0][0]){if(next===keys[0][0])jumped=true;continue;}
      const [k]=trackSegment(keys,t,'linear');
      const end=keys[k+1];
      if(!end||end[1]===keys[k][1])continue;
      if(keys[k][2]==='step'){if(next===end[0])jumped=true;}
      else moving=true;
    }
    if(!jumped)continue;
    const prior=neighbor32(next,-1);
    if(moving&&prior>t&&prior<next)frames.push({...frame(prior),curve:'stepped'});
    else a.curve='stepped';
  }
  return frames;
}

export function mappedFrames(rows,c,project,tolerances){
  const tracks=rows.map(r=>({...r,keys:forwardSteps(r.keys)}));
  const frame=time=>{
    const state={...c};
    for(const {channel,keys} of tracks)if(time>=keys[0][0])state[channel]=sampleTrack(keys,time,'linear');
    return {time,...project(state)};
  };
  const result=componentFrames(tracks,frame);
  if(!tolerances)return result;
  const limits=Object.entries(tolerances);
  const out=[];
  function split(a,b,depth){
    const m=frame((a.time+b.time)/2);
    if(depth<10&&Math.fround(m.time)>Math.fround(a.time)&&Math.fround(m.time)<Math.fround(b.time)&&
      limits.some(([k,budget])=>Math.abs(m[k]-(a[k]+b[k])/2)>budget)){
      split(a,m,depth+1);split(m,b,depth+1);
    }else out.push(a);
  }
  for(const [i,a] of result.entries()){
    if(!result[i+1]||a.curve==='stepped')out.push(a);
    else split(a,result[i+1],0);
  }
  return out;
}

export function mixFrames(rows,c,mixFrame,losses){
  if(rows.length===1||!rows.some(r=>r.channel==='mix'))return mappedFrames(rows,c,mixFrame);
  losses.push(c.id+' 的总权重和分轴动画导回为逐轴采样值');
  const limits=Object.fromEntries(Object.keys(mixFrame(c)).map(k=>[k,.0001]));
  return mappedFrames(rows,c,mixFrame,limits);
}
