import {sampleRgba} from './exposure-render.mjs';
import {minPaintDelta,paintDelta} from './source-stroke-ends.mjs';
import {documentSession} from './model.mjs';
import {openExportFrame} from './export-frame.mjs';
import {separateSourceContour} from './path-subpaths.mjs';
import {contourEdit} from './source-contour-edit.mjs';

const restTolerance=2;

export function restAppearance(before,after){
  let peak=0,overTolerance=0;
  for(let i=0;i<before.length/4;i++){
    const delta=paintDelta(before,after,i);peak=Math.max(peak,delta);
    if(delta>restTolerance)overTolerance++;
  }
  return {peak,overTolerance,tolerance:restTolerance};
}
const overlayColors={lost:[0,132,238,230],added:[245,95,28,230],changed:[189,54,196,230]};
async function checkSeparation(spec,target,selected,remaining,grid,full){
  const {model,raw,newId,fingerprint,revision}=spec;
  const {commands,skin,link,reason}=contourEdit(model,target,newId,selected,remaining);
  if(reason)return {reason};
  const command={op:'batch',expectRevision:revision,expectSourceFingerprint:fingerprint,commands};
  const draft=documentSession(structuredClone(model));draft.dispatch(command);
  const frame=await openExportFrame({...raw,source:draft.model.source},{view:model.view,width:grid.w,height:grid.h});
  try{
    const split=await sampleRgba(frame.svg,frame.svg,grid,[frame.svg]);
    const result=restAppearance(full,split);
    if(result.overTolerance)return {...result,reason:'分离后原稿的静止画面超差'};
    return {...result,command,inheritedSkin:skin?.id??null,sharedMesh:link?.source??null};
  }finally{frame.close();}
}

// A subpath may add paint, cut a hole, or change an object-bounding-box paint server.
// The three renders preserve other source objects, their compositing and their order.
export async function measureContourPaint(svg,node,index,grid,separation){
  const original=node.getAttribute('d'),render=()=>sampleRgba(svg,svg,grid,[svg]);
  const {selected,remaining,count}=separateSourceContour(original,index);
  const full=await render(),absent=await sampleRgba(svg,svg,grid,[svg],[node]);
  let reduced;
  try{
    node.setAttribute('d',remaining);
    reduced=await render();
  }finally{node.setAttribute('d',original);}
  const counts={lost:0,added:0,changed:0},canvas=document.createElement('canvas');
  canvas.width=grid.w;canvas.height=grid.h;
  const context=canvas.getContext('2d'),image=context.createImageData(grid.w,grid.h);
  for(let i=0;i<grid.w*grid.h;i++){
    if(paintDelta(full,reduced,i)<=minPaintDelta)continue;
    const was=paintDelta(full,absent,i)>minPaintDelta,now=paintDelta(reduced,absent,i)>minPaintDelta;
    const role=was&&!now?'lost':!was&&now?'added':'changed';
    counts[role]++;
    image.data.set(overlayColors[role],i*4);
  }
  context.putImageData(image,0,0);
  const result={target:node.id,subpath:index,subpathCount:count,threshold:minPaintDelta,counts,overlay:canvas.toDataURL('image/png')};
  if(separation)result.separation=await checkSeparation(separation,node.id,selected,remaining,grid,full);
  return result;
}
