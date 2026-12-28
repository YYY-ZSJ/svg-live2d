import {at} from './geometry.mjs';
import {validateView} from './project-settings.mjs';
import {openExportFrame} from './export-frame.mjs';
import {exportSamples} from './export-media.mjs';
import {exposureGrid} from './exposure-grid.mjs';
import {checkExposureSchedule,checkExposureMotion,exposureSamples} from './exposure-studies.mjs';
import {relativeSpace,visibleInstance,viewOfBack,sampleComposite,sampleRgba} from './exposure-render.mjs';

export function prepareArea(input,duration){
  let rule=structuredClone(input);
  if(rule?.fps!==undefined||rule?.from!==undefined||rule?.to!==undefined){
    const {fps,from,to,times=[],...rest}=rule;
    if(fps===undefined)throw Error('from 和 to 需要配合 fps 使用');
    if(!Array.isArray(times))throw Error('补采 times 需要秒数数组');
    const frames=exportSamples(duration,{fps,start:from,end:to,includeEnd:true});
    rule={...rest,times:[...frames,...times]};
  }
  if(rule?.region!==undefined){
    if(rule.roi!==undefined)throw Error('请只提供画幅范围 region 或后件局部多边形 roi 之一');
    const [x,y,w,h]=validateView(rule.region);
    rule.roi=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  }
  return rule;
}

// Keep the observed material coordinates in the report, including when rest differs from the source drawing.
export function contactArea(model,drawing,back,{region,...rule}){
  const rest={};
  for(const [id,p] of Object.entries(model.rig.parameters))rest[id]=p.default??Math.max(p.min,Math.min(0,p.max));
  Object.assign(rest,rule.rest??{});
  const neutral=drawing.draw(rest,{inspectGeometry:true});
  if(region){
    if(visibleInstance(back)!==back||neutral.modeling.meshes[back.id]?.surfaceMap)
      throw Error('非线性表面请直接提供后件局部多边形 roi');
    const local=relativeSpace(back,drawing.svg);
    rule.roi=rule.roi.map(p=>at(local,p));
  }
  return {rule,rest,neutral,grid:exposureGrid(rule)};
}

function target(svg,id){
  const n=svg.getElementById(id);
  if(!n||n===svg||n.closest('defs,mask,clipPath,pattern,symbol,filter'))throw Error('接缝需要可绘制对象 '+id);
  return n;
}

async function seamPixels(stage,rule,grid,{time,pose},isolated){
  const state=stage.render(time,pose,true);
  const svg=stage.svg,back=target(svg,rule.back),{instance,surface}=viewOfBack(back,state,grid);
  const before=await sampleComposite(svg,back,grid,surface);
  if(!isolated)return {reference:before};
  const front=visibleInstance(target(svg,rule.front));
  if(instance.contains(front)||front.contains(instance))throw Error('接缝两侧须为独立部件');
  const layer=nodes=>sampleRgba(svg,back,grid,nodes,[],false,surface);
  // Measure both pieces together as well as separately. Shared group opacity is applied only once.
  return {before,front:await layer([front]),back:await layer([instance]),pair:await layer([front,instance])};
}

export async function openSeam(models,input){
  const spec=prepareArea(input,models.before.animation.duration);
  for(const key of ['front','back'])if(typeof spec[key]!=='string'||!spec[key].trim())throw Error('接缝缺少 '+key);
  checkExposureSchedule(spec);
  for(const model of Object.values(models))checkExposureMotion(model,spec);
  const primary=await openExportFrame(models.before,{});
  const ref=models.reference&&await openExportFrame(models.reference,{});
  const {rule,rest,grid}=contactArea(models.before,primary,target(primary.svg,spec.back),spec);
  const {x,y,w,h,step,inside}=grid,samples=exposureSamples(rule,rest);
  const data={rule,referencePose:rest,sourceRevision:models.before.revision,grid:{x,y,width:w,height:h,unitsPerPixel:step},samples};
  async function render(index){
    const sample=index?samples[index-1]:{pose:rest};
    const frames=await seamPixels(primary,rule,grid,sample,true);
    if(ref)Object.assign(frames,await seamPixels(ref,rule,grid,sample,false));
    if(!index){
      const mask=new Uint8ClampedArray(w*h*4);
      for(let i=0;i<inside.length;i++)mask[4*i+3]=inside[i]?255:0;
      frames.mask=mask;
    }
    return frames;
  }
  return {data,render};
}
