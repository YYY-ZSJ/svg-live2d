import {importDrawing} from './svg-dom.mjs';
import {bindPathGuides} from './skeleton-path-dom.mjs';
import {surfacePlan} from './surface-plan.mjs';

export function withPathGuides(model,sample){
  if(!model.rig.constraints?.some(c=>c.type==='path'&&!c.guide))return sample();
  return withRestSurfaces(model,(records,svg)=>sample(bindPathGuides(svg,records,model.rig.constraints)));
}

export function withRestSurfaces(model,read){
  const host=document.createElement('div');
  host.style.cssText='position:fixed;visibility:hidden;inset:0;pointer-events:none';
  document.body.append(host);
  try{
    const svg=importDrawing(host.attachShadow({mode:'open'}),model.source.svg,model.view,model.resources);
    const {records}=surfacePlan(svg,model.rig);
    return read(records,svg);
  }finally{host.remove();}
}
