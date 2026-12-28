import {planarSolver,drivingForces,forceChannels} from './pendulum-planar.mjs';
import {fixedPlayhead,tickSeconds} from './physics-playhead.mjs';
import {physicsHz} from './dynamics-solver.mjs';
import {mix} from './geometry.mjs';

function blend(a,b,u){
  if(u>=1)return b;
  const value={};
  for(const k of forceChannels)value[k]=mix(a[k],b[k],u);
  return value;
}

export function bindPlanar(chain,model,sourceAt){
  const {duration}=model.animation,params=model.rig.parameters;
  const solver=planarSolver(chain,params);
  const read=pose=>drivingForces(chain,params,pose);
  const tick=(old,t,dt)=>solver.step(old,read(sourceAt(t)),dt);
  const warm=chain.warmup??(chain.initial==='cycle'?3:0);
  function initialize(){
    const count=Math.round(warm*physicsHz);
    const at=i=>chain.initial==='cycle'?((duration-i*tickSeconds)%duration+duration)%duration:0;
    let state=tick(null,at(count),0);
    for(let i=count-1;i>=0;i--)state=tick(state,at(i),tickSeconds);
    return state;
  }
  const sample=fixedPlayhead(duration,initialize,tick);
  function realtime(target,dt,reset,preheat,memory){
    let {live,previous,remainder=0}=memory;
    if(!live&&dt===0&&!reset&&preheat===undefined&&chain.initial==='cycle'){
      live=initialize();
    }else if(!live||reset||preheat!==undefined||dt>1){
      live=solver.step(null,target,0);remainder=0;
      const count=Math.round((preheat??warm)*physicsHz);
      for(let i=0;i<count;i++)live=solver.step(live,target,tickSeconds);
    }else{
      const elapsed=remainder+dt;
      const count=Math.floor(elapsed*physicsHz+1e-9);
      for(let n=1;n<=count;n++){
        const phase=dt>0?(n*tickSeconds-remainder)/dt:1;
        live=solver.step(live,blend(previous,target,phase),tickSeconds);
      }
      remainder=Math.max(0,elapsed-count*tickSeconds);
    }
    memory.live=live;memory.previous=target;memory.remainder=remainder;
    return remainder>1e-10?solver.step(live,target,remainder):live;
  }
  const local={};
  return (pose,ctx,memory=local)=>{
    let state;
    if(ctx.delta!==undefined)state=realtime(read(pose),ctx.delta,ctx.resetPhysics,ctx.warmupSeconds,memory);
    else{
      const {states,seconds}=sample(ctx.time,ctx.resetPhysics);
      state=seconds>1e-10?tick(states,ctx.time,seconds):states;
    }
    const weight=chain.mixParameter?Math.max(0,Math.min(1,pose[chain.mixParameter])):1;
    solver.output(state,pose,weight);
  };
}
