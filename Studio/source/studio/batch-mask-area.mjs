import {at} from './geometry.mjs';
import {relativeSpace} from './exposure-render.mjs';

const areaKeys=['x','y','width','height'];
function extent(mask,key){
  const len=mask[key].baseVal;
  if(len.unitType===SVGLength.SVG_LENGTHTYPE_PERCENTAGE)return len.valueInSpecifiedUnits/100;
  if(len.unitType===SVGLength.SVG_LENGTHTYPE_NUMBER)return len.valueInSpecifiedUnits;
  throw Error('相对蒙版范围需要比例或百分数 '+mask.id);
}

// maskUnits scales the viewport with the animated box. maskContentUnits can
// independently keep the artwork in user coordinates. Never stretch that paint.
export function dynamicMaskArea(svg,group,mask,box,boxTransform){
  const [u,v,w,h]=areaKeys.map(k=>extent(mask,k)),root=relativeSpace(svg,group);
  const points=[[u,v],[u+w,v],[u+w,v+h],[u,v+h]].map(([a,b])=>
    at(root,[box.x+a*box.width,box.y+b*box.height]));
  if(!(w>0&&h>0))throw Error('相对蒙版范围退化 '+mask.id);
  return states=>{
    const matrix=boxTransform(states);
    return {points:points.map(p=>at(matrix,p))};
  };
}

// Temporarily open the mask viewport to include paint outside the initial box.
// The original attributes are shared by other layers and must always be restored.
export async function sampleLocalMask(mask,bounds,sample){
  const saved=['maskUnits',...areaKeys].map(key=>[key,mask.getAttribute(key)]);
  const pad=12;
  try{
    mask.setAttribute('maskUnits','userSpaceOnUse');
    for(const k of areaKeys)mask.setAttribute(k,bounds[k]+(k==='x'||k==='y'?-pad:2*pad));
    return await sample();
  }finally{
    for(const [key,value] of saved){
      if(value===null)mask.removeAttribute(key);
      else mask.setAttribute(key,value);
    }
  }
}

// A plain user-space rectangle needs only its four corners, even behind a
// rotating or mirrored parent. Keep rounded or styled definitions on the SVG sampler.
export function rectArea(svg,group,clip,owner){
  const rect=clip?.firstElementChild;
  if(rect?.localName!=='rect'||clip.childElementCount!==1||svg.querySelector('style')||
    [...clip.attributes].some(a=>!['id','clipPathUnits'].includes(a.name))||
    [...rect.attributes].some(a=>a.name!=='id'&&!areaKeys.includes(a.name)))return;
  const [x,y,w,h]=areaKeys.map(k=>rect[k].baseVal.value);
  if(!(w>0&&h>0))return;
  return regionArea(svg,group,owner,[x,y,w,h]);
}

export function regionArea(svg,group,owner,[x,y,w,h]){
  const matrix=relativeSpace(svg,group);
  const points=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(p=>at(matrix,p));
  return states=>{
    const world=states.get(owner)?.matrix;
    return {points:world?points.map(p=>at(world,p)):points};
  };
}
