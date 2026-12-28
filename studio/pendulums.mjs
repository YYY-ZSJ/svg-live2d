import {outfitActivation} from './outfit-activation.mjs';
import {springPlayhead,liveSpring,physicsHz} from './dynamics-solver.mjs';
import {springDefaults} from './dynamics-config.mjs';
import {validatePlanar,segmentOutputs,pendulumOutputIds} from './pendulum-planar.mjs';
import {driverDependencies} from './parameter-drivers.mjs';
import {bindPlanar} from './pendulum-clock.mjs';

export function checkPendulums(model){
  const {rig,animation}=model,outputs=new Set((rig.parameterDrivers??[]).map(d=>d.target));
  const driven=new Set(pendulumOutputIds(rig.pendulums));
  const inputs=driverDependencies(rig);
  function checkInput(id){
    for(const key of inputs(id))if(driven.has(key))throw Error('摆链输入不可依赖摆链输出 '+key);
  }
  for(const chain of rig.pendulums??[]){
    if(!Array.isArray(chain.segments)||!chain.segments.length)throw Error('摆链需要至少一个输出段');
    if(chain.solver==='planar'){
      validatePlanar(chain,rig.parameters);
      chain.inputs.forEach(i=>checkInput(i.parameter));
    }else{
      if(chain.solver!=null||!Object.hasOwn(rig.parameters,chain.input)||
        ![chain.wind??0,chain.gravity??0].every(Number.isFinite))throw Error('摆链输入、外力或依赖无效 '+chain.id);
      checkInput(chain.input);
    }
    checkInput(chain.mixParameter);
    if(chain.mixParameter!=null&&!Object.hasOwn(rig.parameters,chain.mixParameter))throw Error('未知摆链混合参数 '+chain.mixParameter);
    if(chain.solver!=='planar'&&chain.segments.some(s=>s.outputs))throw Error('多输出需要二维摆链');
    for(const record of chain.segments.flatMap(segmentOutputs)){
      const {output,frequency,damping,gain,initial}= {...springDefaults,...record};
      if(!Object.hasOwn(rig.parameters,output)||outputs.has(output)||[animation,...animation.clips??[]].some(a=>!(a!==animation&&a.baked===true)&&Object.hasOwn(a.tracks,output)))
        throw Error('摆链输出缺失或与其他驱动冲突 '+output);
      outputs.add(output);
      if(chain.solver==='planar')continue;
      if(![frequency,damping,gain].every(Number.isFinite)||frequency<=0||frequency>physicsHz/2||damping<=0||!['cycle','rest'].includes(initial))
        throw Error('摆链频率、阻尼或初态无效 '+output);
    }
  }
}

function bindChain(chain,model,sourceAt){
  const params=model.rig.parameters;
  const bias=(chain.wind??0)+(chain.gravity??0);
  const input=p=>p[chain.input]-(params[chain.input].default??0);
  let drive=t=>input(sourceAt(t));
  const rows=chain.segments.map(record=>{
    const s={...springDefaults,...record},p=params[s.output],rest=p.default??0;
    const previous=drive,clock=springPlayhead(s,model.animation.duration,t=>previous(t)+bias);
    const limit=x=>Math.max(p.min,Math.min(p.max,rest+x))-rest;
    drive=t=>limit(clock.sample(t).position);
    return {s,clock,rest,limit,step:liveSpring(s)};
  });
  function realtime(pose,dt,reset,memory){
    const steps=Math.max(1,Math.ceil(dt*physicsHz));
    const springs=memory.springs??=rows.map(()=>({}));
    for(let i=0;i<steps;i++){
      let value=input(pose);
      for(let j=0;j<rows.length;j++){
        const r=rows[j];
        value=r.limit(r.step(value+bias,dt/steps,reset&&i===0,springs[j]));
        pose[r.s.output]=r.rest+value;
      }
    }
  }
  return (pose,ctx,memory)=>{
    if(ctx.delta!==undefined){
      // After long suspension start at the new target instead of replaying unobserved inputs.
      const reset=ctx.resetPhysics||ctx.warmupSeconds!==undefined||ctx.delta>1;
      realtime(pose,reset?0:ctx.delta,reset,memory);
    }else for(const {clock,rest,limit,s} of rows){
      if(ctx.resetPhysics)clock.reset();
      pose[s.output]=rest+limit(clock.sample(ctx.time).position);
    }
    if(chain.mixParameter){
      const mix=Math.max(0,Math.min(1,pose[chain.mixParameter]));
      for(const {s,rest} of rows)pose[s.output]=rest+mix*(pose[s.output]-rest);
    }
  };
}
export function bindPendulums(model,sourceAt){
  const active=outfitActivation(model.rig).pendulums;
  const selected=(model.rig.pendulums??[]).filter(c=>active.has(c.id));
  const outputs=pendulumOutputIds(selected);
  const chains=selected.map(chain=>({
    id:chain.id,local:{},apply:chain.solver==='planar'?bindPlanar(chain,model,sourceAt):bindChain(chain,model,sourceAt)
  }));
  return (pose,context,driver=pose)=>{
    if(!context.animation)return pose;
    for(const {id,local,apply} of chains){
      const shared=context.inertia?.pendulums;
      if(shared&&!shared.has(id))shared.set(id,local);
      apply(driver,context,shared?.get(id)??local);
    }
    if(driver!==pose)for(const id of outputs)pose[id]=driver[id];
    return pose;
  };
}
