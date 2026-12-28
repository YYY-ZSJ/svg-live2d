import {physicsHz} from './dynamics-solver.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {sampleAuthoredMotion,poseEvaluator} from './motion-runtime.mjs';
import {propertySampler} from './property-sampler.mjs';
import {bindSliders} from './animation-slider.mjs';
import {fixedPlayhead,tickSeconds as dt} from './physics-playhead.mjs';
const warmupSeconds=2;

// Snapshots share immutable spring states. Only the map of active constraints is
// advanced, never a previously saved object or the fractional display sample.
function timelinePhysics(model,solve,rules){
  const duration=model.animation.duration,properties=propertySampler(model);
  const evaluate=poseEvaluator(model),sliders=bindSliders(model);
  const cycle=new Set(rules.filter(c=>c.initial==='cycle').map(c=>c.id));
  function frame(states,time,seconds){
    const context={animation:true,time},pose=evaluate(sampleAuthoredMotion(model,time),context);
    solve(pose,properties(time,sliders(pose,context).live),{states,seconds,time});
    return states;
  }
  function initialize(){
    const states=new Map();
    if(cycle.size){
      for(let i=warmupSeconds*physicsHz;i>0;i--)frame(states,((duration-i*dt)%duration+duration)%duration,dt);
      for(const key of states.keys())if(!cycle.has(key))states.delete(key);
    }
    return frame(states,0,dt);
  }
  return fixedPlayhead(duration,initialize,frame,states=>new Map(states));
}

export function animatedSkeleton(model,guides){
  const raw=makeSkeleton(model.rig,guides?.resolve);
  function solve(pose,properties,clock){
    guides?.reset();
    return raw(pose,properties.bones,properties.constraints,clock,properties.final,properties.projection);
  }
  const rules=model.rig.constraints?.filter(c=>c.type==='physics')??[];
  if(!rules.length)return (pose,properties)=>solve(pose,properties);
  const atTime=timelinePhysics(model,solve,rules);
  const local=new Map();
  return (pose,properties,context={})=>{
    if(!context.animation)return solve(pose,properties);
    const {time=0,delta,resetPhysics}=context;
    let clock;
    if(delta===undefined)clock={...atTime(time,resetPhysics),time};
    else{
      const live=context.inertia?.bones??local;
      if(resetPhysics||delta>1)live.clear();
      clock={states:live,seconds:live.size?delta:0};
    }
    const result=solve(pose,properties,clock);
    result.physics=Object.fromEntries([...clock.states].map(([id,state])=>[id,{
      force:[...state.force],offset:[...state.offset],speed:[...state.speed],reset:state.reset
    }]));
    return result;
  };
}
