import {sampleRgba} from './exposure-render.mjs';
import {minPaintDelta,paintDelta} from './source-stroke-ends.mjs';
import {documentSession} from './model.mjs';
import {openExportFrame} from './export-frame.mjs';
import {separateSourceContour} from './path-subpaths.mjs';
import {relatedBindings} from './structure-inspection.mjs';
import {copyId} from './vector-references.mjs';

const restTolerance=2;
const overlayColors={lost:[0,132,238,230],added:[245,95,28,230],changed:[189,54,196,230]};
const bindingLabels={form:'关键形',curve:'曲线',strand:'发束锚点',meshLink:'共用网格',physics:'物理',
  deformer:'变形器',surface:'投影表面',order:'绘序',eye:'眼睑',gaze:'视线',occlusion:'遮挡',crossing:'局部绘序',
  slot:'插槽',attachment:'裁剪附件',path:'导向路径',ink:'伴随线稿',material:'材质轨道',bone:'头部骨骼'};

// Adjacent siblings already inherit their ancestors. A moving mesh must stay
// on one master so future edits to its weights and deformer reach both paths.
function contourBinding(model,target,newId){
  const patch=model.exposures?.find(p=>p.objects.includes(target)||p.contour&&[p.rule.material,p.rule.outline].includes(target));
  if(patch)return {reason:'此轮廓仍由补片 '+patch.id+' 管理，请先移除该补片，分离后重新检查暴露范围'};
  const bindings=relatedBindings(model,new Set([target])).filter(b=>b.targets.length);
  const {skins=[],meshLinks=[]}=model.rig,skin=skins.find(s=>s.target===target);
  const share=skin?.mesh&&!skin.regionBinding&&(!!skin.vertexWeights||bindings.some(b=>b.type==='deformer'));
  const blocked=bindings.filter(b=>b.type!=='skin'&&!(share&&b.type==='deformer'))
    .map(b=>[bindingLabels[b.type]??b.type,b.id].filter(Boolean).join(' '));
  if(skin?.mesh&&!share)blocked.push('网格蒙皮 '+skin.id);
  if(blocked.length)return {reason:'无法自动迁移'+blocked.join('、')+'，请先改用父组控制，或解除相关绑定后分离并重新绑定'};
  if(!skin)return {};
  if(share){
    const id=copyId(new Set([newId,...meshLinks.map(l=>l.id)]),skin.id);
    return {link:{id,target:newId,source:skin.id,...(skin.render?{render:skin.render}:{})}};
  }
  const id=copyId(new Set([newId,...skins.map(s=>s.id)]),skin.id);
  return {skin:{id,target:newId,weights:{...skin.weights}}};
}

async function checkSeparation(spec,target,selected,remaining,grid,full){
  if(!remaining)return {reason:'原稿只有一条子路径'};
  const {model,raw,newId,fingerprint,revision}=spec;
  const {skin,link,reason}=contourBinding(model,target,newId);
  if(reason)return {reason};
  const command={op:'batch',expectRevision:revision,expectSourceFingerprint:fingerprint,commands:[
    {op:'duplicate',id:target,newId},{op:'attr',id:target,name:'d',value:remaining},
    {op:'attr',id:newId,name:'d',value:selected}]};
  if(skin)command.commands.push({op:'skin.set',value:skin});
  if(link)command.commands.push({op:'meshLink.set',value:link});
  const draft=documentSession(structuredClone(model));draft.dispatch(command);
  const frame=await openExportFrame({...raw,source:draft.model.source},{view:model.view,width:grid.w,height:grid.h});
  try{
    const split=await sampleRgba(frame.svg,frame.svg,grid,[frame.svg]);
    let peak=0,overTolerance=0;
    for(let i=0;i<grid.w*grid.h;i++){
      const delta=paintDelta(full,split,i);peak=Math.max(peak,delta);
      if(delta>restTolerance)overTolerance++;
    }
    const result={peak,overTolerance,tolerance:restTolerance};
    if(overTolerance)return {...result,reason:'分离后原稿的静止画面超差'};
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
