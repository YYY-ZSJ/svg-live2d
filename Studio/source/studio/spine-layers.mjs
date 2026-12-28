import {at,invert} from './geometry.mjs';
import {refineNested} from './spine-nested.mjs';
import {refinePositions} from './skin-refinement.mjs';
import {materialSpace} from './material-space.mjs';
import {importDrawing} from './svg-dom.mjs';
import {openExportFrame,pngBlob} from './export-frame.mjs';
import {drawVisibility} from './skin-appearance.mjs';
import {screen,drawRuns,drawingTargets,drawingGroups,cropTexture} from './drawing-layers.mjs';
import {proofPixels} from './spine-proof.mjs';
export {screen} from './drawing-layers.mjs';

function mountSource(host,model){
  const svg=importDrawing(host,model.source.svg,model.view,model.resources);
  svg.style.overflow='visible';
  return {svg,frame:svg,draw(){}};
}

// Capture each part at original density even if the animation starts off stage.
// Allow for antialiasing and strokes. Never move the source viewport or pivot.
function paintRegion(nodes,width,height){
  const points=[];
  for(const node of nodes){
    const box=node.getBBox(),m=screen(node),style=getComputedStyle(node);
    const margin=style.stroke==='none'?0:parseFloat(style.strokeWidth)||0;
    for(const x of [box.x-margin,box.x+box.width+margin])
      for(const y of [box.y-margin,box.y+box.height+margin])points.push(at(m,[x,y]));
  }
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const x=Math.floor(Math.min(...xs)),y=Math.floor(Math.min(...ys));
  const r=Math.ceil(Math.max(...xs)),b=Math.ceil(Math.max(...ys));
  if(x>=0&&y>=0&&r<=width&&b<=height)return;
  const pad=12;
  return {x:x-pad,y:y-pad,width:r-x+2*pad,height:b-y+2*pad};
}

function prepareRuns({svg,width,height},model){
  const {targets}=drawingTargets(model),runs=drawRuns(svg,targets);
  for(const slot of model.rig.slots??[])for(const id of Object.values(slot.choices)){
    drawVisibility(svg.getElementById(id))(1,true,true);
  }
  for(const run of runs){
    run.matrix=screen(run.target);
    run.box=paintRegion(run.nodes,width,height);
    run.groups=drawingGroups(svg,run.target).filter(id=>targets.has(id)||id===run.target.id)
      .map(id=>{
        const el=svg.getElementById(id);
        return {id,matrix:screen(el),opacity:Number(getComputedStyle(el).opacity)};
      });
    run.show=run.nodes.map(drawVisibility);
  }
  for(const run of runs)for(const show of run.show)show(1,false);
  return runs;
}

async function paintRun(raw,run,vertices){
  const {box,show}=run;
  for(const toggle of show)toggle(1,true);
  const canvas=await raw.pixels(undefined,undefined,box);
  for(const toggle of show)toggle(1,false);
  if(!box)return cropTexture(canvas,vertices);
  const result=cropTexture(canvas,vertices.map(([x,y])=>[x-box.x,y-box.y]));
  if(result){
    result.left+=box.x+(box.width-raw.width)/2;
    result.top-=box.y+(box.height-raw.height)/2;
  }
  return result;
}

function layerSurface(run,meshes,skins){
  const chain=run.groups.filter(g=>meshes[g.id]?.surfaceMap);
  const source=chain[0],surface=source?.id;
  let skin=skins.get(run.target.id);
  if(!surface||surface!==run.target.id)return {skin,surface,vertices:[]};
  const map=meshes[surface].surfaceMap;
  if(!skin?.mesh)skin={...skin,mesh:{vertices:map.source,triangles:map.triangles}};
  const vertices=skin.mesh.vertices.map(v=>at(source.matrix,v));
  const shape=chain.length>1?refineNested(skin,vertices):{skin,vertices};
  return {surface,...shape};
}

// A moving decal uses its own material extent. Moving the entire parent cage
// with a tiny decal would put its corners outside the very cage being sampled.
function decal(raw,run,region,{surface,skin}){
  const {width,height}=region,x=region.left+raw.width/2,y=raw.height/2-region.top;
  const corners=[[x,y],[x+width,y],[x+width,y+height],[x,y+height]],back=invert(run.matrix);
  const embedded=corners.map(p=>at(back,p)),mesh={vertices:embedded,triangles:[[0,1,2],[0,2,3]]};
  return {surface,embedded,...refineNested({...skin,mesh},corners)};
}

// A child's surfaceMap already includes its own cage. Finish the projection through
// its enclosing cages. A paint-only child starts instead in its own source space.
export function partPoints(part,modeling,stage,time){
  if(!part.surface)return;
  const {node,embedded,surface,svg}=part;
  let points=embedded??modeling.meshes[surface].surfaceMap.svg;
  if(part.splits)points=refinePositions(part.skin.mesh,[...points]);
  try{
    const space=materialSpace(svg,node,modeling,!embedded);
    return points.map(p=>at(stage,space.screen(p)));
  }catch(e){
    throw Error(part.id+' 在 '+time.toFixed(4)+' 秒无法穿过父网格，'+e.message+'，请扩展父网格或导出逐帧版');
  }
}

export async function paintParts(model,options,stage,zip,warnings,meshes){
  const raw=await openExportFrame(model,{...options,readPixels:true},undefined,stage,mountSource);
  const {svg}=raw,parts=[];
  try{
    const runs=prepareRuns(raw,model);
    // Budget 32 MiB for comparison textures, with a 320 px minimum per layer.
    const limit=Math.max(320,Math.min(1024,Math.floor(Math.sqrt(8388608/runs.length))));
    const skins=new Map((model.rig.skins??[]).map(s=>[s.target,s]));
    for(const run of runs){
      if(options.signal?.aborted)throw Error('导出已取消');
      const {target,nodes,matrix,groups}=run;
      const id=target===svg?null:target.id||null,geometry=layerSurface(run,meshes,skins);
      const crop=await paintRun(raw,run,geometry.vertices);
      if(!crop){warnings.add((id??'背景')+' 没有可见像素，未写入贴图');continue;}
      const {tile,...bounds}=crop,name='part-'+String(parts.length+1).padStart(4,'0');
      const region={name,...bounds},proof=proofPixels(tile,limit);
      if(!options.atlasSize)await zip.add('images/'+name+'.png',await pngBlob(tile));
      const shape=geometry.surface&&geometry.surface!==id?decal(raw,run,region,geometry):geometry;
      parts.push({id,matrix,groups,...shape,region,proof,tile:options.atlasSize?tile:null,objects:nodes.map(el=>el.id).filter(Boolean)});
    }
    return parts;
  }finally{raw.close();}
}
