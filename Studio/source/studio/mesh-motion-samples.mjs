import {at,invert} from './geometry.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {openSurfacePlan} from './open-surface-plan.mjs';
import {surfaceEvaluator} from './surface-evaluator.mjs';
import {keyTime,timelineRows} from './timeline-rows.mjs';

export const timeSliceMs=15;
export const yieldToEditor=()=>new Promise(resolve=>setTimeout(resolve,0));

export function* motionTimes(animation,fps){
  if(!(fps>0&&fps<=240))throw Error('请指定 0 到 240 之间的正帧率');
  const {duration}=animation,keys=new Set([duration]);
  for(const row of timelineRows(animation))for(const k of row.keys)keys.add(keyTime(k));
  for(const layer of animation.layers??[])if(layer.enabled){keys.add(layer.start);keys.add(layer.end);}
  let frame=0;
  for(const t of [...keys].sort((a,b)=>a-b)){
    if(t<0||t>duration)continue;
    while(frame/fps<t-1e-9)yield frame++/fps;
    if(Math.abs(frame/fps-t)<1e-9)frame++;
    yield t;
  }
}

export function meshSamples(model,selected,raw=false){
  const {plan,close}=openSurfacePlan(model);
  try{return planSamples(model,plan,selected,raw);}
  finally{close();}
}

export function planSamples(model,plan,selected,raw=false){
  const tracked=new Set(plan.records.filter(r=>selected.has(r.skin?.id)));
  if(tracked.size!==selected.size)throw Error('未找到要检查的网格');
  for(const r of plan.records){
    if(tracked.has(r.link?.master)||r.sharedEdges?.some(e=>tracked.has(e.source)))tracked.add(r);
    if(tracked.has(r)&&r.glue)for(const member of r.glue.members)tracked.add(member);
  }
  // Keep joint arcs, constraints and glue. Only suppress post-pose fold correction.
  if(raw)for(const r of tracked)r.guard=null;
  const {states,evaluateFrame}=surfaceEvaluator(model,plan);
  const meshes=[...tracked].map(r=>({
    skin:r.skin.id?r.skin:{...r.skin,id:r.id},state:states.get(r),parent:states.get(r.parent),
    get warpedParent(){
      for(let p=r.parent;p;p=p.parent)if(states.get(p).matrix===null)return p.id;
    }
  }));
  return (time,inspect)=>{
    const {frame}=evaluateFrame(sampleAuthoredMotion(model,time),{time,animation:true});
    inspect?.(frame);
    return meshes;
  };
}

export function materialPoints(state){
  const {plane,points}=state;
  if(!plane)return points;
  if(plane.edgeOn)return null;
  const back=invert(plane.matrix);
  return points.map(p=>at(back,p));
}
