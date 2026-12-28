import {pathSegments} from './path-data.mjs';
import {element,userLength,ovalRadii} from './svg-dom.mjs';

export const shapeTags='circle,ellipse,rect,polygon,polyline';
const dimensions=new Set(['x','y','width','height','cx','cy','r','rx','ry','points','d']);

// 四段三次曲线覆盖一象限，单位圆径向误差小于 6.7e-8。
// 四个轴端点取精确值，避免闭合时多出一段极短的边。
const steps=4,angle=Math.PI/(2*steps),handle=4/3*Math.tan(angle/4);
const arc=Array.from({length:steps*4},(_,i)=>{
  const t=(i%steps)*angle,x=Math.cos(t),y=Math.sin(t);
  return [[x,y],[-y,x],[-x,-y],[y,-x]][Math.floor(i/steps)];
});

function rounded(left,top,right,bottom,rx,ry){
  const corners=[[right,bottom],[left,bottom],[left,top],[right,top]];
  const out=[];
  for(const [i,[u,v]] of arc.entries()){
    const [cx,cy]=corners[Math.floor(i/steps)],[a,b]=arc[(i+1)%arc.length];
    if(!i)out.push('M'+(cx+rx)+' '+cy);
    else if(i%steps===0){
      const prev=corners[i/steps-1];
      if(cx!==prev[0]||cy!==prev[1])out.push('L'+(cx+rx*u)+' '+(cy+ry*v));
    }
    out.push('C'+[cx+rx*(u-v*handle),cy+ry*(v+u*handle),
      cx+rx*(a+b*handle),cy+ry*(b-a*handle),cx+rx*a,cy+ry*b].join(' '));
  }
  return out.join(' ')+' Z';
}

export function shapePath(tag,attrs){
  function number(key,fallback=0){
    if(attrs[key]==null)return fallback;
    const value=userLength(attrs[key]);
    if(!Number.isFinite(value))throw Error(tag+' 的 '+key+' 仅可使用用户单位或 px');
    return value;
  }
  if(tag==='polygon'||tag==='polyline'){
    const values=attrs.points??'';
    if(/[^\d\s.,e+-]/i.test(values))throw Error(tag+' 的顶点坐标无效');
    const points=pathSegments('M'+values);
    if(points.length<3)throw Error(tag+' 的填充至少需要三个顶点');
    return points.map((s,i)=>(i?'L':'M')+s.end.join(' ')).join(' ')+' Z';
  }
  if(tag==='rect'){
    const x=number('x'),y=number('y'),w=number('width'),h=number('height');
    if(w<=0||h<=0)throw Error('矩形的宽高必须为正');
    const rx=Math.min(w/2,number('rx',number('ry'))),ry=Math.min(h/2,number('ry',number('rx')));
    if(rx<0||ry<0)throw Error('矩形的圆角半径不能为负');
    if(rx&&ry)return rounded(x+rx,y+ry,x+w-rx,y+h-ry,rx,ry);
    return 'M'+x+' '+y+' L'+(x+w)+' '+y+' L'+(x+w)+' '+(y+h)+' L'+x+' '+(y+h)+' Z';
  }
  if(tag!=='circle'&&tag!=='ellipse')throw Error('未支持的图元 '+tag);
  const cx=number('cx'),cy=number('cy');
  const [rx,ry]=ovalRadii(tag,attrs);
  if(rx<=0||ry<=0)throw Error(tag+' 的半径必须为正');
  return rounded(cx,cy,cx,cy,rx,ry);
}

export function elementPath(node){
  if(node.localName==='path')return node.getAttribute('d');
  const attrs=Object.fromEntries([...node.attributes].map(a=>[a.name,a.value]));
  return shapePath(node.localName,attrs);
}

// 仅在活动显示树中替换。原件、它的 ID 和周围绘序在复原后保持不变。
export function shapeDisplay(original){
  const path=element('path'),d=elementPath(original);
  for(const a of original.attributes)if(!dimensions.has(a.name))path.setAttributeNS(a.namespaceURI,a.name,a.value);
  for(const child of original.childNodes)path.append(child.cloneNode(true));
  return {path,d,original};
}
