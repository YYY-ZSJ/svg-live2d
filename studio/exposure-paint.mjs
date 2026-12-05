import {mul,unit} from './geometry.mjs';
import {relativeSpace,svgMatrix} from './exposure-render.mjs';

function gradientChain(svg,first) {
  const chain=[],seen=new Set();let el=first;
  while(el){
    if(seen.has(el))throw Error('渐变引用成环');seen.add(el);chain.push(el);
    const href=el.getAttribute('href')??el.getAttribute('xlink:href');el=href?.startsWith('#')?svg.getElementById(href.slice(1)):null;
  }
  return chain;
}
function numberInBox(v) {
  const text=String(v).trim(),n=text.endsWith('%')?Number(text.slice(0,-1))/100:Number(text);
  if(!Number.isFinite(n))throw Error('此渐变坐标不能换算为对象局部坐标');return n;
}

export function exposurePaint(svg,path,patchId,allowAlpha=false) {
  const s=getComputedStyle(path),fill=s.fill,match=/^url\(\s*["']?[^#)]*#([^"')]+)["']?\s*\)/.exec(fill);
  if(fill==='none'||!(Number(s.fillOpacity)>0)||!(Number(s.opacity)>0))throw Error('请选择有可见填色的衣料路径');
  if(!allowAlpha&&(Number(s.fillOpacity)<1||Number(s.opacity)<1))throw Error('半透明衣料可使用两侧延续检查');
  const paint={fill:match?'url(#'+match[1]+')':fill};
  if(Number(s.fillOpacity)!==1)paint.fillOpacity=Number(s.fillOpacity);
  if(Number(s.opacity)!==1)paint.opacity=Number(s.opacity);
  if(!match)return paint;
  const el=svg.getElementById(match[1]);if(!el)throw Error('找不到后件材质');
  if(el.localName==='pattern'){
    if(el.getAttribute('patternUnits')!=='userSpaceOnUse'||el.getAttribute('patternContentUnits')==='objectBoundingBox')throw Error('此图案需要先建立用户坐标材质');
    return paint;
  }
  if(!['linearGradient','radialGradient'].includes(el.localName))throw Error('请为补片指定纯色、渐变或用户坐标图案');
  const chain=gradientChain(svg,el), attr=(k,fallback)=>chain.find(n=>n.hasAttribute(k))?.getAttribute(k)??fallback;
  if(attr('gradientUnits','objectBoundingBox')==='userSpaceOnUse')return paint;
  const box=path.getBBox(),t=chain.find(n=>n.hasAttribute('gradientTransform'));
  if(!box.width||!box.height)throw Error('材质路径包围框没有面积');
  let matrix=unit;
  if(t)for(let i=0;i<t.gradientTransform.baseVal.numberOfItems;i++){
    const m=t.gradientTransform.baseVal.getItem(i).matrix;matrix=mul(matrix,[m.a,m.b,m.c,m.d,m.e,m.f]);
  }
  const binding=mul([box.width,0,0,box.height,box.x,box.y],matrix),id=patchId+'-paint';
  const coords=el.localName==='linearGradient'?{x1:0,y1:0,x2:1,y2:0}:{cx:.5,cy:.5,r:.5,fx:attr('cx',.5),fy:attr('cy',.5),fr:0};
  const attributes={id,href:'#'+el.id,gradientUnits:'userSpaceOnUse',gradientTransform:svgMatrix(binding)};
  for(const [k,v] of Object.entries(coords))attributes[k]=String(numberInBox(attr(k,v)));
  return {...paint,fill:'url(#'+id+')',gradient:[el.localName,attributes]};
}

export function patchFrame(back,material,parent) {
  return {backToMaterial:relativeSpace(material,back),materialToParent:relativeSpace(parent,material)};
}
