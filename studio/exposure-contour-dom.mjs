import {contourCandidates,witnessedAdditions} from './exposure-contour.mjs';
import {nativePaintFrame} from './exposure-paint.mjs';
import {sharedOutline} from './exposure-outline.mjs';

export function nativeContour(material,svg,rule,grid,frame,restFront,missing,refine=true,otherVisibility=null) {
  const prior=material.getAttribute('d'),css=getComputedStyle(material);
  if(css.stroke!=='none'||css.markerStart!=='none'||css.markerMid!=='none'||css.markerEnd!=='none')
    return {withheld:'原生轮廓延续仅处理独立填色；描边或标记需单独确认'};
  const ancestry=new Set();
  const outline=rule.outline?svg.getElementById(rule.outline):null;
  for(const target of [material,outline])for(let n=target;n&&n!==svg;n=n.parentElement)if(n.id)ancestry.add('#'+n.id);
  if([...svg.querySelectorAll('use')].some(n=>ancestry.has(n.getAttribute('href')??n.getAttributeNS('http://www.w3.org/1999/xlink','href'))))
    return {withheld:'同一材质在其他 use 中重复显示，请先拆成独立表面'};
  const choices=contourCandidates(prior,rule.roi,frame.backToMaterial,grid.step,rule.contourMode==='corner'?'corner':refine?'adaptive':'unsplit');
  if(!choices.length)return {withheld:'缺口两端没有相互吻合的曲线证据，或没有完整的内孔'};
  if(choices.length>16)return {withheld:'局部候选过多，请收紧接触多边形'};
  const ctx=svg.ownerDocument.createElement('canvas').getContext('2d'),fill=css.fillRule,original=new Path2D(prior);
  const accepts=path=>(x,y)=>ctx.isPointInPath(path,x,y,fill);
  const checked=[];
  for(const choice of choices){
    const hidden=choice.method==='enclosed-void'?null:otherVisibility;
    const seen=witnessedAdditions(grid,restFront,missing,accepts(original),accepts(new Path2D(choice.d)),frame.backToMaterial,hidden);
    if(seen)checked.push({...choice,...seen});
  }
  if(checked.length!==1)return {withheld:checked.length?'存在多处满足的轮廓，请缩小区域分开确认':'候选超出原前件覆盖或缺少实际显露证据'};
  const choice=checked[0];let paintBinding;
  try{paintBinding=nativePaintFrame(svg,material);}catch(error){return {withheld:error.message};}
  const before=material.getBBox(),oldCss=css.d;let paintBox;
  try{
    material.setAttribute('d',choice.d);const after=material.getBBox();
    if(oldCss&&oldCss===getComputedStyle(material).d)return {withheld:'样式表接管了实际路径，请先编辑其几何来源'};
    if(paintBinding.dependsOnBox&&['x','y','width','height'].some(k=>Math.abs(after[k]-before[k])>1e-6)){
      if(rule.paintFrame!=='keep-visible')return {withheld:'修正会改变源包围框与材质坐标；如要保持现有花纹的位置，请勾选固定可见材质坐标'};
      paintBox=[before.x,before.y,before.width,before.height];
    }
  }finally{material.setAttribute('d',prior);}
  const {d,...evidence}=choice,proposal={id:rule.id+'-completion',kind:'source-contour',target:rule.material,beforeD:prior,d,evidence,paintBinding,backToMaterial:frame.backToMaterial,inferred:true};
  if(paintBox)proposal.paintBox=paintBox;
  if(outline){
    const s=getComputedStyle(outline);
    if(s.fill!=='none'||s.stroke==='none'||s.strokeDasharray!=='none'||s.strokeLinecap!=='butt'||
        [s.markerStart,s.markerMid,s.markerEnd].some(v=>v!=='none'))return {withheld:'共同描边需为实线、平端和独立无填色的源路径'};
    if(s.stroke.startsWith('url('))return {withheld:'描边使用材质服务器，请先确认其局部材质坐标'};
    const beforeD=outline.getAttribute('d'),toMaterial=frame.outlineToMaterial;
    const extension=sharedOutline(beforeD,d,evidence,toMaterial);
    if(!extension)return {withheld:'描边两端及相邻控制点未与填色切口吻合，请核对共享归属'};
    const beforeCss=s.d;
    try{
      outline.setAttribute('d',extension.d);
      if(beforeCss&&beforeCss===getComputedStyle(outline).d)return {withheld:'样式表接管了描边的实际几何'};
    }finally{outline.setAttribute('d',beforeD);}
    proposal.outline={target:rule.outline,beforeD,toMaterial,...extension};
  }
  return {proposal};
}
