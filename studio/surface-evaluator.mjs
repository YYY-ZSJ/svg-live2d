import {bindLids} from './batch-eye-layout.mjs';
import {batchProjection} from './batch-projection.mjs';
import {mountDynamics} from './dynamics.mjs';
import {mountModeling} from './modeling-runtime.mjs';
import {poseEvaluator} from './motion-runtime.mjs';
import {bindSliders} from './animation-slider.mjs';
import {mul,unit} from './geometry.mjs';

// Playback and authoring evaluate the same surfaces without reading back pixels.
export function surfaceStates(plan,{buffers=true}={}){
  const states=new Map();
  const root={matrix:unit,alpha:1},parent=r=>states.get(r.parent)??root;
  // The plan belongs to the shared atlas. Mutable vertex buffers belong to one actor.
  for(const r of plan.records){
    const rest=!buffers||r.curve||r.link||r.curveSheet||r.sharedEdges?null:r.rest;
    states.set(r,{root:r.root,buffer:rest?.map(p=>[p[0],p[1]])});
  }
  return {root,states,parent};
}

export function surfaceEvaluator(model,plan,orders=[]){
  const {root,states,parent}=surfaceStates(plan);
  const lids=bindLids(plan,states);
  const output={plan,orders,buffer:r=>states.get(r).buffer,
    base(r){
      const m=parent(r).matrix,state=states.get(r),basis=state.lid?mul(state.root,state.lid):state.root;
      return !m||m===unit?basis:mul(m,basis);
    },
    draw(r,result,visible,base,plane){
      const state=states.get(r);
      state.hidden=visible===false||!result.visible||r.pureOpacity&&result.opacity===0;
      state.alpha=state.hidden?0:parent(r).alpha*(r.isolateAlpha?1:result.opacity);
      if(state.lid)state.alpha*=state.lidAlpha;
      if(r.isolateAlpha)state.isolatedAlpha=result.opacity;
      state.matrix=result.affine?mul(base,mul(result.affine,r.rootInverse)):null;
      state.base=base;state.points=result.posedVertices;state.plane=plane;
    }};
  const modeling=mountModeling(null,model,null,output),evaluate=poseEvaluator(model),sliders=bindSliders(model);
  const projection=batchProjection(model,plan.records);
  const dynamics=model.rig.physics?.length?mountDynamics(null,model,projection?.hair,modeling.bindPhysics):null;
  function evaluateFrame(values,context){
    const pose=evaluate(values,context);
    context=sliders(pose,context);
    const motion=projection?.sample(pose,states),physics=dynamics?.(pose,context)??[];
    lids?.(pose);
    const frame=modeling(pose,context);
    let tipTravel=motion?.tipTravel??0;
    for(const curve of Object.values(frame.curves))tipTravel=Math.max(tipTravel,curve.tipTravel);
    return {pose,context,frame,physics,tipTravel,motion};
  }
  return {root,states,evaluateFrame};
}
