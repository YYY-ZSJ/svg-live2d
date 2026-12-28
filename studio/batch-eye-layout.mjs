import {invert,mul} from './geometry.mjs';
import {relativeSpace} from './exposure-render.mjs';
import {eyeGeometry,lidState} from './eyelids.mjs';
import {indexTree} from './document-read.mjs';
import {sourceSpaces,resolveRest} from './binding-anchors.mjs';

const globe=new Set(['white','iris','light']);

// Keep compact eyes on a single overlay. An eye split across the author's
// paint tree needs separate windows so other artwork can pass between them.
export function eyeLayout(model,svg,targets){
  const whole=new Map(),members=new Map(),lids=[];
  let index,spaces;
  const tree=model.source.svg,eyes=model.rig.eyes??[];
  const painted=new Set(eyes.flatMap(e=>Object.values(e.members).flat()));
  for(const def of eyes){
    const eye=def.anchors?resolveRest('eye',def,index??=indexTree(tree),spaces??=sourceSpaces(tree)):def;
    const root=svg.getElementById(eye.surface);
    const parts=Object.entries(eye.members).flatMap(([kind,ids])=>ids.map(id=>({kind,id})));
    const nested=root&&[...root.querySelectorAll('[id]')].some(n=>
      targets.has(n.id)||painted.has(n.id)&&!parts.some(p=>p.id===n.id));
    if(root&&!painted.has(root.id)&&!nested&&parts.every(p=>root.contains(svg.getElementById(p.id)))){
      whole.set(eye.surface,{eye});continue;
    }
    const aperture=svg.getElementById(eye.aperture);
    const {closed,lift}=eyeGeometry(eye,aperture),roles=[];
    for(const {kind,id} of parts){
      if(members.has(id))throw Error('眼部笔画重复归属 '+id);
      targets.add(id);
      if(globe.has(kind))members.set(id,{eye,kind});
      else{
        const basis=relativeSpace(svg.getElementById(id),aperture);
        roles.push({id,kind,basis,inverse:invert(basis)});
      }
    }
    lids.push({parameter:eye.parameter,closed,lift,roles});
  }
  function forRun(run,groups){
    if(whole.has(run.target.id))return whole.get(run.target.id);
    const id=groups.find(k=>members.has(k));
    return members.get(id);
  }
  return {whole,lids,forRun};
}

export function bindLids(plan,states){
  if(!plan.lids?.length)return;
  const records=new Map(plan.records.map(r=>[r.id,r]));
  const list=plan.lids.map(lid=>{
    const {parameter,roles}=lid;
    const bound=roles.map(r=>({...r,state:states.get(records.get(r.id))}));
    let previous;
    return pose=>{
      const k=pose[parameter];
      if(k===previous)return;
      const shape=lidState(lid,k);
      for(const {kind,basis,inverse,state} of bound){
        state.lid=mul(basis,mul(shape[kind+'Matrix'],inverse));
        state.lidAlpha=kind==='lower'?shape.lowerOpacity:1;
      }
      previous=k;
    };
  });
  return pose=>{for(const update of list)update(pose);};
}
