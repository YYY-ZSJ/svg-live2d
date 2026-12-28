import {paintChain,gradientMatrix} from './svg-dom.mjs';
import {relativeSpace} from './exposure-render.mjs';
import {localGradient} from './exposure-local-paint.mjs';

export const materialStyle=(path,contour)=>{
  const s=getComputedStyle(path);
  const fill={fill:s.fill,opacity:s.opacity,fillOpacity:s.fillOpacity};
  if(!contour)return fill;
  return {...fill,fillRule:s.fillRule,paintOrder:s.paintOrder,stroke:s.stroke,...s.stroke!=='none'&&{strokeWidth:s.strokeWidth,strokeOpacity:s.strokeOpacity,
    strokeDasharray:s.strokeDasharray,strokeLinejoin:s.strokeLinejoin,strokeLinecap:s.strokeLinecap,strokeMiterlimit:s.strokeMiterlimit,
    vectorEffect:s.vectorEffect},markerStart:s.markerStart,markerMid:s.markerMid,markerEnd:s.markerEnd};
};

function referencedPaint(svg,path){
  const s=getComputedStyle(path),fill=s.fill,match=/^url\(\s*["']?[^#)]*#([^"')]+)["']?\s*\)/.exec(fill);
  if(fill==='none'||!(Number(s.fillOpacity)>0)||!(Number(s.opacity)>0))throw Error('请选择有可见填色的衣料路径');
  const el=match?svg.getElementById(match[1]):null;
  if(match&&!el)throw Error('找不到后件材质');
  return {s,fill:el?'url(#'+el.id+')':fill,el};
}
export function nativePaintFrame(svg,path){
  const {el}=referencedPaint(svg,path);
  if(!el)return {kind:'color',dependsOnBox:false};
  const chain=paintChain(svg,el),attr=(key,fallback)=>chain.find(n=>n.hasAttribute(key))?.getAttribute(key)??fallback;
  if(el.localName==='pattern'){
    const units=attr('patternUnits','objectBoundingBox'),content=attr('patternContentUnits','userSpaceOnUse'),viewBox=Boolean(attr('viewBox',''));
    return {kind:'pattern',server:el.id,units,content,viewBox,dependsOnBox:units==='objectBoundingBox'||(!viewBox&&content==='objectBoundingBox')};
  }
  if(!['linearGradient','radialGradient'].includes(el.localName))throw Error('请为原生衣纹指定纯色、渐变或图案');
  const units=attr('gradientUnits','objectBoundingBox');return {kind:el.localName,server:el.id,units,dependsOnBox:units==='objectBoundingBox'};
}
export function exposurePaint(svg,path,patchId,allowAlpha=false) {
  const {s,fill,el}=referencedPaint(svg,path);
  if(!allowAlpha&&(Number(s.fillOpacity)<1||Number(s.opacity)<1))throw Error('半透明衣料可使用两侧延续检查');
  const paint={fill};
  if(Number(s.fillOpacity)!==1)paint.fillOpacity=Number(s.fillOpacity);
  if(Number(s.opacity)!==1)paint.opacity=Number(s.opacity);
  if(!el)return paint;
  if(el.localName==='pattern'){
    if(el.getAttribute('patternUnits')!=='userSpaceOnUse'||el.getAttribute('patternContentUnits')==='objectBoundingBox')throw Error('此图案需要先建立用户坐标材质');
    return paint;
  }
  if(!['linearGradient','radialGradient'].includes(el.localName))throw Error('请为补片指定纯色、渐变或用户坐标图案');
  const chain=paintChain(svg,el), attr=(k,fallback)=>chain.find(n=>n.hasAttribute(k))?.getAttribute(k)??fallback;
  if(attr('gradientUnits','objectBoundingBox')==='userSpaceOnUse')return paint;
  const box=path.getBBox();
  if(!box.width||!box.height)throw Error('材质路径包围框没有面积');
  const id=patchId+'-paint',gradient=localGradient(el.localName,attr,gradientMatrix(chain),[box.x,box.y,box.width,box.height],id,el.id);
  return {...paint,fill:'url(#'+id+')',gradient};
}

export function patchFrame(back,material,parent) {
  return {backToMaterial:relativeSpace(material,back),materialToParent:relativeSpace(parent,material)};
}
