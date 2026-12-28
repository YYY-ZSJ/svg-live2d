import {loadModel,createInstance} from './web-runtime.mjs';
import {restoreSurfacePlan} from './surface-plan.mjs';
import {surfaceEvaluator} from './surface-evaluator.mjs';
import {frameLayout,writeSurfaces} from './batch-frame.mjs';

function bindActor(model,plan,physicsClock){
  const events=[];
  let solver;
  function renderer(source){
    solver=surfaceEvaluator(source,plan);
    return {draw:solver.evaluateFrame};
  }
  const actor=createInstance(model,{renderer,physicsClock,onEvent:e=>events.push(e)});
  function advance(commands,dt,layout,data,offset){
    for(const [name,args] of commands)actor[name](...args);
    const {pose,frame,context,physics,motion,tipTravel}=actor.update(dt);
    writeSurfaces(layout,solver.states,data,offset);
    const {activeBones,attachments,bones,slots,slotTints,outfitStack,properties,folded}=frame;
    return {pose,physics,tipTravel,events:events.splice(0),time:actor.time,elapsed:actor.elapsed,
      frame:{activeBones,attachments,bones,slots,slotTints,outfitStack,folded,properties:{orders:properties.orders}},
      context:{animation:context.animation,time:context.time,live:context.live},
      motion:motion&&{landmarks:motion.landmarks,rootError:motion.rootError}};
  }
  return {advance,dispose:actor.dispose};
}

function playback(source,measurements){
  const model=loadModel(source),plan=restoreSurfacePlan(model.rig,measurements);
  const layout=frameLayout(plan),actors=new Map();
  return ({batch,dt,buffer})=>{
    const present=new Set(batch.map(entry=>entry.id));
    for(const [id,a] of actors)if(!present.has(id)){a.dispose();actors.delete(id);}
    const size=layout.stride*batch.length;
    const data=buffer?.length===size?buffer:new Float64Array(size);
    const frames=batch.map(({id,commands,physicsClock},i)=>{
      if(!actors.has(id))actors.set(id,bindActor(model,plan,physicsClock));
      return actors.get(id).advance(commands,dt,layout,data,layout.stride*i);
    });
    return {frames,buffer:data};
  };
}

let advance;
self.onmessage=({data})=>{
  try{
    if(data.model){
      advance=playback(data.model,data.measurements);
      self.postMessage({ready:true});
    }else{
      const start=data.profile&&performance.now();
      const result=advance(data);
      if(data.profile)result.workMs=performance.now()-start;
      self.postMessage(result,[result.buffer.buffer]);
    }
  }catch(error){self.postMessage({error:error.message});}
};
