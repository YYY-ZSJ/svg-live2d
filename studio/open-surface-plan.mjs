import {importDrawing} from './svg-dom.mjs';
import {eyeLayout} from './batch-eye-layout.mjs';
import {drawingTargets,projectionTargets} from './drawing-layers.mjs';
import {drawVisibility} from './skin-appearance.mjs';
import {surfacePlan} from './surface-plan.mjs';

export function openSurfacePlan(model,{batch=false}={}){
  const {rig,view}=model,holder=document.createElement('div');
  // A player may hide its body while loading. Measure authored visibility only.
  holder.style.cssText='position:fixed;left:-200vw;top:0;opacity:0;visibility:visible;pointer-events:none;width:'+view[2]+'px;height:'+view[3]+'px';
  document.body.append(holder);
  try{
    const svg=importDrawing(holder.attachShadow({mode:'open'}),model.source.svg,view,model.resources);
    svg.style.overflow='visible';
    for(const slot of rig.slots??[])for(const id of Object.values(slot.choices))drawVisibility(svg.getElementById(id))(1,true,true);
    const projected=projectionTargets(rig);
    const drawing=batch?drawingTargets(model,projected):null;
    if(batch)for(const form of rig.outlines??[])drawing.targets.add(form.target);
    const eyes=batch?eyeLayout(model,svg,drawing.targets):null;
    const lids=eyes?.lids.flatMap(e=>e.roles.map(r=>r.id))??[];
    const plan=surfacePlan(svg,rig,true,[...projected,...lids]);
    if(lids.length)plan.lids=eyes.lids;
    return {svg,plan,drawing,eyes,projected,close:()=>holder.remove()};
  }catch(error){holder.remove();throw error;}
}
