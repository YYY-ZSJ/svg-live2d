import {sampleAlpha,sampleRgba} from './exposure-render.mjs';
import {openExportFrame} from './export-frame.mjs';
import {documentSession} from './model.mjs';
import {standaloneSourceContours,separateSourceContour} from './path-subpaths.mjs';
import {relatedBindings,surfaceBindings} from './structure-inspection.mjs';
import {minPaintDelta,paintDelta} from './source-stroke-ends.mjs';
import {nativeStrokeSampling} from './source-stroke-record.mjs';
import {restAppearance} from './source-contour-paint.mjs';
import {copyId} from './vector-references.mjs';

const {opaqueAlpha}=nativeStrokeSampling;
const color={interior:[0,150,122,200],edge:[49,116,214,235],outside:[238,85,47,255]};

function onFringe(owner,width,i){
  const x=i%width;
  for(const row of [i-width,i,i+width]){
    if(owner[row]>minPaintDelta||x&&owner[row-1]>minPaintDelta||x<width-1&&owner[row+1]>minPaintDelta)return true;
  }
  return false;
}

function support(owner,width,shape,full,without,overlay){
  let painted=0,uncovered=0,detached=0,visible=0,edge=0,outside=0;
  for(let i=0;i<owner.length;i++){
    const empty=owner[i]<=minPaintDelta;
    if(shape[i]>minPaintDelta)painted++;
    if(shape[i]>minPaintDelta&&empty){
      uncovered++;
      if(!onFringe(owner,width,i))detached++;
    }
    if(paintDelta(full,without,i)<=minPaintDelta)continue;
    visible++;
    if(empty)outside++;
    else if(owner[i]<opaqueAlpha)edge++;
    if(overlay)overlay.set(empty?color.outside:owner[i]<opaqueAlpha?color.edge:color.interior,4*i);
  }
  return {painted,uncovered,detached,visible,edge,outside};
}

async function measure(svg,node,owner,grid){
  const original=node.getAttribute('d'),parts=standaloneSourceContours(original);
  const baseline=()=>sampleRgba(svg,svg,grid,[svg]);
  const alpha=target=>sampleAlpha(svg,svg,grid,[target]);
  const base=await alpha(owner),full=await baseline(),absent=await sampleRgba(svg,svg,grid,[svg],[node]);
  const canvas=document.createElement('canvas');canvas.width=grid.w;canvas.height=grid.h;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(grid.w,grid.h);
  const total=support(base,grid.w,await alpha(node),full,absent,image.data);
  ctx.putImageData(image,0,0);
  const rows=[];
  try{
    for(const [subpath,part] of parts.entries()){
      if(parts.length===1){rows.push({subpath,...total});break;}
      node.setAttribute('d',part);const shape=await alpha(node);
      node.setAttribute('d',separateSourceContour(original,subpath).remaining);
      rows.push({subpath,...support(base,grid.w,shape,full,await baseline())});
    }
  }finally{node.setAttribute('d',original);}
  return {total,rows,overlay:canvas.toDataURL('image/png')};
}

async function restPixels(model,grid){
  const frame=await openExportFrame(model,{width:grid.w,height:grid.h,readPixels:true});
  try{
    const canvas=await frame.pixels(null,model.pose);
    return canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  }finally{frame.close();}
}

function planLink(model,result){
  const {target,owner,rows,total,sourceFingerprint,sourceRevision}=result;
  if(!total.visible)return {reason:'整张原稿上看不到该绘片的贡献'};
  if(total.outside||rows.some(r=>r.outside))return {reason:'存在主体外可见画色，请检查该轮廓是否需要独立运动'};
  if(total.detached||rows.some(r=>r.detached))return {reason:'遮挡下有轮廓超出主体一像素边缘，请分别核实归属'};
  if(rows.some(r=>!r.painted))return {reason:'有子路径未测得独立覆盖，请放大原稿或核实遮罩'};
  if(relatedBindings(model,new Set([target])).length)return {reason:'绘片已有独立绑定，请先核对现有归属'};
  if(model.exposures?.some(e=>e.objects.includes(target)||e.rule.material===target||e.rule.outline===target))
    return {reason:'此绘片由显露补片管理，请先复查该补片'};
  const surface=surfaceBindings(model.rig).get(owner),links=model.rig.meshLinks??[];
  if(!surface)return {reason:'主体需要已绑定的发束曲线或蒙皮网格'};
  const existing=links.find(link=>link.id===surface.link);
  if(existing?.ownDeform||existing?.materialToSource)return {reason:'主体使用独立修形或自定义材质定位，请选原主网格'};
  const preferred='surface/'+target,used=new Set(links.map(l=>l.id));
  const id=used.has(preferred)?copyId(used,preferred):preferred;
  const evidence={basis:result.basis,sourceFingerprint,owner,total,subpaths:rows.length,
    unseen:rows.filter(r=>!r.visible).map(r=>r.subpath),pixelSize:[result.grid.w,result.grid.h]};
  const render=existing?.render??model.rig.skins?.find(s=>surface.kind==='skin'&&s.id===surface.id)?.render;
  const value={id,sourceKind:surface.kind,source:surface.id,target,...(render?{render}:{}),evidence};
  return {command:{op:'meshLink.set',value,expectRevision:sourceRevision,expectSourceFingerprint:sourceFingerprint}};
}

export async function reviewSurface(model,svg,node,owner,grid,fingerprint){
  const result={target:node.id,owner:owner.id,sourceRevision:model.revision,sourceFingerprint:fingerprint,
    basis:'rest-svg-surface-overlap',grid,threshold:minPaintDelta};
  Object.assign(result,await measure(svg,node,owner,grid));
  if(model.revision!==result.sourceRevision)throw Error('测量期间工程已变更，请重新测量整片');
  const {command,reason}=planLink(model,result);
  if(reason)return {...result,reason};
  const draft=documentSession(structuredClone(model));
  try{draft.dispatch(command);}catch(e){return {...result,reason:e.message};}
  const rest=restAppearance(await restPixels(model,grid),await restPixels(draft.model,grid));
  if(model.revision!==result.sourceRevision)throw Error('试绑期间工程已变更，请重新测量整片');
  return rest.overTolerance?{...result,rest,reason:'共用表面会改变当前姿态的画色'}:{...result,rest,command};
}
