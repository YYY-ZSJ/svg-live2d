import {contourCandidates,contourModeFor,witnessedAdditions} from './exposure-contour.mjs';
import {nativePaintFrame} from './exposure-paint.mjs';
import {at,invert} from './geometry.mjs';
import {relativeSpace} from './exposure-render.mjs';
import {sharedOutline} from './exposure-outline.mjs';

function setSourceStroke(ctx,css){
  const width=Number(css.strokeWidth.replace(/px$/,''));
  if(css.stroke.startsWith('url(')||css.strokeDasharray!=='none'||css.vectorEffect!=='none'||
     !Number.isFinite(width)||!['round','bevel','miter'].includes(css.strokeLinejoin))return false;
  ctx.lineWidth=width;ctx.lineJoin=css.strokeLinejoin;ctx.lineCap=css.strokeLinecap;
  ctx.miterLimit=Number(css.strokeMiterlimit);
  return true;
}

// Canvas flattens thin curves at its own resolution. Test the stroke at the sampling grid's
// resolution, applying one uniform scale so rotation or shear cannot distort its width.
function strokeTest(ctx,grid,toMaterial,original){
  const [a,b,c,d]=invert(toMaterial),scale=Math.max(1,Math.hypot(a,b)/grid.step,Math.hypot(c,d)/grid.step);
  const [x,y]=at(toMaterial,[grid.x,grid.y]),matrix=new DOMMatrix().scale(scale).translate(-x,-y);
  const scaled=path=>{const result=new Path2D();result.addPath(path,matrix);return result;};
  ctx.lineWidth*=scale;
  const prior=scaled(original);
  return path=>{
    const next=scaled(path);
    return (u,v)=>{
      const i=(u-x)*scale,j=(v-y)*scale;
      return ctx.isPointInStroke(prior,i,j)!==ctx.isPointInStroke(next,i,j);
    };
  };
}

const opaque=color=>/^rgb\(\d+,\s*\d+,\s*\d+\)$/.test(color);

export function spanWindowFor(svg,material,grid,restFront,proposal){
  const s=getComputedStyle(material);
  if(proposal.paintBinding.kind!=='color'||proposal.paintBox||proposal.outline||
     !opaque(s.fill)||!opaque(s.stroke)||[s.opacity,s.fillOpacity,s.strokeOpacity].some(v=>v!=='1')||
     s.filter!=='none'||s.clipPath!=='none'||s.maskImage!=='none'||material.hasAttribute('mask')||
     s.mixBlendMode!=='normal'||material.children.length||grid.inside.some((v,i)=>v&&restFront[i]!==255))return null;
  // A screen-sized offscreen surface keeps the original raster origin. Cropping the
  // retained mask to the path box can move unrelated subpixel contours in the same SVG.
  const toMaterial=relativeSpace(material,svg),view=svg.viewBox.baseVal,box=material.getBBox();
  const corners=[view.x,view.x+view.width].flatMap(x=>[view.y,view.y+view.height].map(y=>at(toMaterial,[x,y])));
  const pad=parseFloat(s.strokeWidth)*Math.max(1,Number(s.strokeMiterlimit));
  const x=Math.min(box.x,...corners.map(p=>p[0]))-pad,y=Math.min(box.y,...corners.map(p=>p[1]))-pad;
  const right=Math.max(box.x+box.width,...corners.map(p=>p[0]))+pad;
  const bottom=Math.max(box.y+box.height,...corners.map(p=>p[1]))+pad;
  return [x,y,right-x,bottom-y];
}

export function nativeContour(material,svg,rule,grid,frame,restFront,missing,refine=true,otherVisibility=null) {
  const prior=material.getAttribute('d'),css=getComputedStyle(material);
  if([css.markerStart,css.markerMid,css.markerEnd].some(v=>v!=='none'))return {withheld:'带路径标记的衣纹请单独确认'};
  const ctx=svg.ownerDocument.createElement('canvas').getContext('2d'),stroked=css.stroke!=='none'&&css.strokeWidth!=='0px';
  if(stroked&&!setSourceStroke(ctx,css))return {withheld:'此衣纹的描边材质、虚线或变换需单独确认，当前可核对同一路径上的实色实线'};
  const outline=rule.outline?svg.getElementById(rule.outline):null;
  const choices=contourCandidates(prior,rule.roi,frame.backToMaterial,grid.step,contourModeFor(rule,refine));
  if(!choices.length)return {withheld:rule.contourMode==='source-span'?'两侧相邻段与缺口不能在采样误差内还原为同一条三次曲线':'缺口两端没有相互吻合的曲线证据，或没有完整的内孔'};
  if(choices.length>16)return {withheld:'局部候选过多，请收紧接触多边形'};
  const fill=css.fillRule,original=new Path2D(prior);
  const accepts=path=>(x,y)=>ctx.isPointInPath(path,x,y,fill);
  const stroke=stroked?strokeTest(ctx,grid,frame.backToMaterial,original):null;
  const checked=[],rejectedContours=[];
  for(const choice of choices){
    const hidden=choice.method==='enclosed-void'?null:otherVisibility,candidate=new Path2D(choice.d);
    const strokeChanged=stroke?.(candidate);
    const seen=witnessedAdditions(grid,restFront,missing,accepts(original),accepts(candidate),frame.backToMaterial,hidden,strokeChanged,
      reason=>rejectedContours.push({method:choice.method,representation:choice.representation,...reason}));
    if(seen)checked.push({...choice,...seen});
  }
  if(!checked.length)return {withheld:'候选超出原前件覆盖或缺少实际显露证据',rejectedContours};
  if(checked.length>1)return {withheld:'存在多处满足的轮廓，请缩小区域分开确认'};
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
