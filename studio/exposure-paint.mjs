import {mul,unit} from './geometry.mjs';
import {relativeSpace} from './exposure-render.mjs';
import {localGradient} from './exposure-local-paint.mjs';

function paintChain(svg,first) {
  const chain=[],seen=new Set();let el=first;
  while(el){
    if(seen.has(el))throw Error('材质引用成环');seen.add(el);chain.push(el);
    const href=el.getAttribute('href')??el.getAttribute('xlink:href');el=href?.startsWith('#')?svg.getElementById(href.slice(1)):null;
  }
  return chain;
}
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
  const box=path.getBBox(),t=chain.find(n=>n.hasAttribute('gradientTransform'));
  if(!box.width||!box.height)throw Error('材质路径包围框没有面积');
  let matrix=unit;
  if(t)for(let i=0;i<t.gradientTransform.baseVal.numberOfItems;i++){
    const m=t.gradientTransform.baseVal.getItem(i).matrix;matrix=mul(matrix,[m.a,m.b,m.c,m.d,m.e,m.f]);
  }
  const id=patchId+'-paint',gradient=localGradient(el.localName,attr,matrix,[box.x,box.y,box.width,box.height],id,el.id);
  return {...paint,fill:'url(#'+id+')',gradient};
}

export function patchFrame(back,material,parent) {
  return {backToMaterial:relativeSpace(material,back),materialToParent:relativeSpace(parent,material)};
}
