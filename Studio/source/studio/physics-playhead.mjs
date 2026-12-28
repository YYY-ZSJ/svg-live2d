import {physicsHz} from './dynamics-solver.mjs';

export const tickSeconds=1/physicsHz;
const checkpointLimit=180;

// Keep the last whole-tick state separate from the fractional display sample.
export function fixedPlayhead(duration,initial,advance,copy=state=>state){
  const saved=new Map();
  let tick=0,states;
  return (seconds,reset=false)=>{
    if(!Number.isFinite(seconds))throw Error('物理时间无效');
    const t=Math.max(0,Math.min(duration,seconds)),end=Math.floor(t*physicsHz+1e-9);
    if(reset||!states){
      states=initial();tick=0;saved.clear();saved.set(0,copy(states));
    }
    if(end<tick){
      const latest=Math.max(...[...saved.keys()].filter(i=>i<=end));
      states=copy(saved.get(latest));tick=latest;
    }
    while(tick<end){
      states=advance(states,++tick*tickSeconds,tickSeconds);
      if(tick%physicsHz===0){
        if(saved.size>=checkpointLimit)saved.delete([...saved.keys()][1]);
        saved.set(tick,copy(states));
      }
    }
    return {states:copy(states),seconds:Math.max(0,t-tick*tickSeconds)};
  };
}
