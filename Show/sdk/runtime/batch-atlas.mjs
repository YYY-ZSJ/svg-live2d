import {bindMattes} from './batch-occlusion.mjs';
import {crossingSpans,bindCrossings} from './batch-crossings.mjs';
import {cageStack} from './batch-nested.mjs';
import {splitEffects,sampleSourceMask} from './batch-source-masks.mjs';
import {partStack} from './batch-parts.mjs';
import {at} from './geometry.mjs';
import {batchEye} from './batch-eyes.mjs';
import {filterGuard} from './batch-solid.mjs';
import {compactSurface} from './batch-mesh-range.mjs';
import {outlineRegion,trimOutlineGrid} from './batch-outline-region.mjs';
import {outlineLayers,outlineTile} from './batch-outlines.mjs';
import {drawRuns,drawingGroups,cropTexture} from './drawing-layers.mjs';
import {referenceRuns,sampleBrush,stampGeometry} from './batch-references.mjs';
import {openSurfacePlan} from './open-surface-plan.mjs';
import {relativeSpace} from './exposure-render.mjs';
import {layerSampler,strokePadding} from './batch-raster.mjs';
import {layoutPages,place,textureBytes,border} from './atlas-layout.mjs';
import {selectTier,checkedLayer,decodePages} from './atlas-reader.mjs';

const quad=[0,1,2,0,2,3];
// Transparent margin covers the full bilinear footprint of the smallest sampled mip.
export const maxMip=3;
const transparentMargin=1<<maxMip;
export function batchIssue({rig}){
  const unsupported=['inkBindings','drawIslands'];
  const key=unsupported.find(id=>rig[id]?.length);
  if(key||rig.gaze)return '需要 SVG 动态合成 '+(key??'gaze');
}

function sampleGrid(svg,nodes,scale,pad=0,surface){
  // Include material outside the original view. Motion can bring it into the viewport.
  const [l,t,r,b]=Array.isArray(pad)?pad:[pad,pad,pad,pad],margin=Math.max(12,4/scale);
  const bounds=nodes.flatMap(node=>{
    const box=node.getBBox(),m=relativeSpace(svg,node);
    return [box.x-(margin+l),box.x+box.width+(margin+r)].flatMap(x=>
      [box.y-(margin+t),box.y+box.height+(margin+b)].map(y=>at(m,[x,y])));
  });
  if(surface)for(const point of surface.skin.mesh.vertices)bounds.push(at(surface.root,point));
  const dim=i=>{
    let lo=Infinity,hi=-Infinity;
    for(const p of bounds){
      lo=Math.min(lo,p[i]);hi=Math.max(hi,p[i]);
    }
    const start=Math.floor(lo*scale);
    return [start/scale,Math.ceil(hi*scale)-start];
  };
  const [x,w]=dim(0),[y,h]=dim(1);
  if(![w,h].every(n=>Number.isInteger(n)&&n>0&&n<=8192)||w*h>16777216)
    throw Error('单层采样区超出预算 '+nodes[0].id);
  return {x,y,w,h,step:1/scale};
}

async function rasterLayer(svg,run,record,scale,sample,pad=0){
  const mesh=record?.skin?.mesh,grid=sampleGrid(svg,run.nodes,scale,pad);
  const {x,y,w,h}=grid,pixels=await sample(svg,grid,run.nodes);
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  canvas.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0);
  const points=mesh?.vertices.map(p=>at(record.root,p)).map(([u,v])=>[(u-x)*scale,(v-y)*scale])??[];
  const crop=cropTexture(canvas,points,transparentMargin);
  if(!crop){
    if(!pad)return null;
    throw Error('加宽后未能采集到描边 '+run.target.id);
  }
  const {width,height,tile}=crop,left=crop.left+w/2,top=h/2-crop.top;
  // Retry a bounded stroke once. Keep the same grid budget and edge check on the new sample.
  if(!mesh&&(left<=-transparentMargin||top<=-transparentMargin||left+width>=w+transparentMargin||top+height>=h+transparentMargin)){
    const extra=!pad&&strokePadding(svg,run.nodes);
    if(extra)return rasterLayer(svg,run,record,scale,sample,extra);
    throw Error('请改用 SVG 以保留描边或滤镜边界 '+run.target.id);
  }
  return {tile,...mesh&&{ink:crop.ink},...layerGeometry(record,scale,[x+left/scale,y+top/scale],crop)};
}

function layerGeometry(record,scale,origin,{width,height}){
  const [x,y]=origin,mesh=record?.skin?.mesh,corners=[[0,0],[width,0],[width,height],[0,height]];
  const uv=mesh?mesh.vertices.map(p=>at(record.root,p)).map(([u,v])=>[(u-x)*scale,(v-y)*scale]):corners;
  const positions=mesh?mesh.vertices:corners.map(([u,v])=>[x+u/scale,y+v/scale]);
  return {width,height,origin,uv,positions,indices:mesh?mesh.triangles.flat():quad,mesh:!!mesh};
}

function appendOutline(layers,layer,svg,node,forms,scale,limit,tier){
  const {surface,outer}=layer;
  const tile=outlineTile(svg,node,forms,pad=>sampleGrid(svg,[node],scale,pad,surface));
  const full=tile.full;
  const split=tier?tier.layers[layer.name].split:
    Math.max(full.w,full.h)+2*border<=limit;
  const region=surface&&!outer&&split&&outlineRegion(tile,forms,surface,transparentMargin);
  if(tier&&split&&!region)throw Error('轮廓分片与画稿不符 '+layer.target);
  const grid=region?.grid??trimOutlineGrid(full,tile.tight(),transparentMargin);
  const {x,y,w:width,h:height}=grid;
  const geometry=layerGeometry(surface,scale,[x,y],{width,height});
  const uv=geometry.uv.map(([u,v])=>[u/width,v/height]);
  layers.push({...layer,...geometry,uv,create:()=>tile.actor(grid),outline:true,
    ...region&&{indices:region.active,split:true}});
  if(!region)return;
  const rest={...layer,name:layers.length};
  restoreLayer(tier,rest,surface);
  if(!tier)Object.assign(rest,layerGeometry(surface,scale,[full.x,full.y],{width:full.w,height:full.h}),{tile:tile.fixed()});
  else if(!rest.indices)throw Error('轮廓图集缺少静态绘片 '+layer.target);
  rest.indices=region.still;
  layers.push(rest);
}

function locate(layer,page,{x,y,width,height},sheet){
  layer.page=page;layer.region={x,y,width,height};
  layer.uv=layer.uv.map(([u,v])=>[(u+x)/sheet.width,(v+y)/sheet.height]);
  return layer;
}

function packLayers(layers,limit){
  const sheets=layoutPages(layers.filter(l=>l.tile),limit);
  return sheets.map(({width,height,regions},page)=>{
    width=Math.ceil(width/transparentMargin)*transparentMargin;height=Math.ceil(height/transparentMargin)*transparentMargin;
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d');
    for(const region of regions){
      const layer=layers[region.name];
      place(ctx,layer.tile,region);delete layer.tile;
      locate(layer,page,region,canvas);
    }
    return canvas;
  });
}

function restoreLayer(tier,layer,surface,eye,outline){
  if(!tier)return;
  const saved=checkedLayer(tier.layers[layer.name],layer.target,tier.pages,eye,layer.polygon,outline);
  if(!saved||layer.polygon)return;
  const {page,region,origin}=saved;
  if(saved.ink)layer.ink=saved.ink;
  Object.assign(layer,locate(layerGeometry(surface,tier.scale,origin,region),page,region,tier.pages[page]));
}

export async function compileAtlas(model,scale,limit,source,signal){
  signal?.throwIfAborted();
  const reason=batchIssue(model);if(reason)throw Error(reason);
  if(!Number.isFinite(scale)||scale<=0)throw Error('纹理比例应为正数');
  if(!Number.isInteger(limit)||limit<16||limit>8192)throw Error('图集边长应为 16–8192 的整数');
  limit-=limit%transparentMargin;
  const tier=source&&selectTier(source,model,scale,limit);
  if(tier)scale=tier.scale;
  const {rig}=model,{svg,plan,projected,eyes,drawing,close}=openSurfacePlan(model,{batch:true});
  try{
    const {targets,colors,twoTone}=drawing,outlines=outlineLayers(svg,rig);
    for(const rule of rig.occlusion??[])targets.add(rule.foreground);
    const spans=crossingSpans(svg,rig,targets);
    const parts=partStack(svg,rig,targets);
    const instances=referenceRuns(svg,plan,targets,colors),brushes=new Map();
    const runs=drawRuns(svg,targets,[...parts.blends,...instances.keys()]),layers=[],sample=layerSampler(svg);
    for(const id of eyes.whole.keys())if(!runs.some(r=>r.target.id===id&&r.nodes.length===1&&r.nodes[0]===r.target))
      throw Error('眼部包含独立变形器 '+id);
    const authored={...plan,rig};
    const cages=cageStack(rig,projected);
    const {masks,groupTint}=splitEffects(svg,runs,authored,drawing,parts);
    for(const run of runs){
      signal?.throwIfAborted();
      const parents=plan.records.filter(r=>r.node.contains(run.target)),owner=parents.at(-1);
      const {surface,outer}=cages(parents),groups=drawingGroups(svg,run.target),eye=eyes.forRun(run,groups);
      if((surface||outer)&&eye)throw Error('眼部的网格形变需要 SVG');
      const stamps=instances.get(run.target),forms=outlines.get(run.target);
      if(forms&&(stamps||eye))throw Error('轮廓和眼部遮罩或实例重叠，请使用 SVG '+run.target.id);
      const layer={name:layers.length,target:run.target.id,groups,owner,surface,outer,parts:parts.active?parts.path(run.nodes[0]):undefined};
      // A split group owns both its loose paths and its animated children. Tint the union once.
      if(run.nodes[0]!==run.target&&colors.has(layer.target))layer.groupTint=true;
      restoreLayer(tier,layer,surface,eye,forms);
      if(forms){
        appendOutline(layers,layer,svg,run.target,forms,scale,limit,tier);
        outlines.delete(run.target);
        continue;
      }
      if(stamps){
        if(surface||outer||eye)throw Error('动态引用与网格嵌套需要 SVG '+run.target.id);
        layer.stamps=stamps;
        if(!tier)await sampleBrush(svg,layer,brushes,r=>rasterLayer(svg,r,null,scale,sample));
      }else if(eye){
        const aperture=plan.get(eye.eye.aperture),nodes=eye.kind?[aperture,...run.nodes]:run.nodes;
        Object.assign(layer,await batchEye(model,svg,run,sampleGrid(aperture,nodes,scale),eye,sample));
      }else if(!tier)Object.assign(layer,await rasterLayer(svg,run,surface,scale,sample));
      layers.push(layer);
    }
    signal?.throwIfAborted();
    if(outlines.size)throw Error('未能独立绘制动态轮廓，请使用 SVG '+outlines.keys().next().value?.id);
    bindCrossings(spans,svg,plan,targets,masks,layers,parts);
    const localOrder=!!(spans.length||rig.occlusion?.length);
    if(rig.occlusion?.length)bindMattes(svg,model,plan,layers,parts);
    if(tier&&tier.layers.length!==layers.length+masks.length)throw Error('图集图层数与画稿不符');
    const stencils=[];
    for(const mask of masks){
      signal?.throwIfAborted();
      const {layer}=mask;
      layer.name=layers.length+stencils.length;
      restoreLayer(tier,layer,layer.surface);
      if(!tier&&!layer.polygon)Object.assign(layer,await sampleSourceMask(mask,run=>rasterLayer(svg,run,layer.surface,scale,sample)));
      stencils.push(layer);
    }
    const pages=tier?await decodePages(source,tier):packLayers([...layers,...stencils],limit);
    for(const layer of layers){
      if(layer.stamps)stampGeometry(layer);
      else compactSurface(layer,pages,filterGuard(maxMip));
    }
    if(!pages.length&&!layers.some(l=>l.create))throw Error('未检测到可见的材质');
    const bytes=pages.reduce((n,page)=>n+textureBytes(page,maxMip),0);
    const nested=layers.filter(l=>l.outer&&l.indices);
    return {plan,pages,layers,scale,bytes,stencils,nested,localOrder,groupTint,parts:parts.active||localOrder,
      edges:Math.max(parts.edges,rig.occlusion?.length||stencils.some(s=>s.area)?4:0),tinted:colors.size>0,twoTone};
  }finally{close();}
}
