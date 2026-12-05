import {mul} from './geometry.mjs';
import {parseTransform} from './vector-transform.mjs';
import {contourEdges} from './eye-fit.mjs';

const gradientTags=['linearGradient','radialGradient'];
function numeric(value,allowPercent) {
  const v=String(value).trim(),m=/^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(%|px)?$/i.exec(v);
  if(!m||!Number.isFinite(+m[1])||m[2]==='%'&&!allowPercent||m[2]==='px'&&allowPercent)
    throw Error('此材质长度依赖视口或其他单位，请先换算成明确的局部长度');
  return +m[1]/(m[2]==='%'?100:1);
}
export function localGradient(tag,attr,transform,box,id,source) {
  const [x,y,w,h]=box,m=mul([w,0,0,h,x,y],transform);
  const attrs={id,href:'#'+source,gradientUnits:'userSpaceOnUse',gradientTransform:'matrix('+m.join(' ')+')'};
  const defaults=tag==='linearGradient'?{x1:0,y1:0,x2:1,y2:0}:{cx:.5,cy:.5,r:.5,fx:attr('cx',.5),fy:attr('cy',.5),fr:0};
  for(const [key,fallback] of Object.entries(defaults))attrs[key]=String(numeric(attr(key,fallback),true));
  return [tag,attrs];
}
function patternFrame(attr,box,id,source) {
  const [x,y,w,h]=box,relative=attr('patternUnits','objectBoundingBox')==='objectBoundingBox';
  const relativeContent=!attr('viewBox','')&&attr('patternContentUnits','userSpaceOnUse')==='objectBoundingBox';
  if(!relative&&!relativeContent)throw Error('此图案已经使用固定材质坐标');
  const attrs={id,href:'#'+source,patternUnits:'userSpaceOnUse'};
  const tile=(k,extent)=>numeric(attr(k,0),relative)*(relative?extent:1);
  const width=tile('width',w),height=tile('height',h);
  if(width<=0||height<=0)throw Error('图案必须具有非空图块');
  if(relative)Object.assign(attrs,{x:String(x+tile('x',w)),y:String(y+tile('y',h)),width:String(width),height:String(height)});
  if(relativeContent)Object.assign(attrs,{viewBox:[0,0,width/w,height/h].join(' '),preserveAspectRatio:'none'});
  return ['pattern',attrs];
}
export function sourcePaintBox(d,box) {
  if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite)||box[2]<=0||box[3]<=0)throw Error('材质参考框无效');
  const tolerance=Math.max(1,box[2],box[3])*1e-5,limits=[Infinity,Infinity,-Infinity,-Infinity];
  for(const ring of contourEdges(d,tolerance))for(const [x,y] of ring){
    limits[0]=Math.min(limits[0],x);limits[1]=Math.min(limits[1],y);limits[2]=Math.max(limits[2],x);limits[3]=Math.max(limits[3],y);
  }
  const goal=[box[0],box[1],box[0]+box[2],box[1]+box[3]];
  if(!limits.every((value,i)=>Math.abs(value-goal[i])<=2*tolerance))throw Error('材质参考框与当前源路径不符，需重新观察原姿态');
}
export function localPaintServer(index,source,id,box) {
  const first=index.get(source),tag=first?.[0];
  if(tag!=='pattern'&&!gradientTags.includes(tag))throw Error('材质引用需要现有渐变或图案');
  const chain=[],seen=new Set();let node=first;
  while(node){
    if(seen.has(node)||node[0]!==tag&&!(gradientTags.includes(node[0])&&gradientTags.includes(tag)))throw Error('材质模板形成循环或类型不兼容');
    seen.add(node);chain.push(node);
    if(node.slice(2).some(child=>['animate','animateTransform','set'].includes(child?.[0])))throw Error('动态材质坐标需要单独绑定');
    const href=node[1].href??node[1]['xlink:href'];
    if(!href)break;
    if(!href.startsWith('#')||!index.has(href.slice(1)))throw Error('材质模板需要已解析的本地引用');
    node=index.get(href.slice(1));
  }
  const sameType=chain.filter(n=>n[0]===tag);
  const attr=(key,fallback)=>{
    const templates=tag==='pattern'||key==='gradientUnits'||key==='gradientTransform'?chain:sameType;
    return templates.find(n=>Object.hasOwn(n[1],key))?.[1][key]??fallback;
  };
  if(tag==='pattern')return patternFrame(attr,box,id,source);
  if(attr('gradientUnits','objectBoundingBox')!=='objectBoundingBox')throw Error('此渐变已经使用固定材质坐标');
  return localGradient(tag,attr,parseTransform(attr('gradientTransform','')),box,id,source);
}
