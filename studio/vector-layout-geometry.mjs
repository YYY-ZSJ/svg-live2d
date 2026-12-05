import {at,mul,unit} from './geometry.mjs';
import {parseTransform} from './vector-transform.mjs';
import {contourEdges} from './eye-fit.mjs';

const resources=new Set(['defs','clipPath','mask','pattern','symbol','marker','style','title','desc','metadata']);
const containers=new Set(['g','a']);
export const geometryStyle=/(?:^|[;{])\s*(?:transform(?:-origin|-box)?|translate|rotate|scale|d|x|y|width|height|cx|cy|r|rx|ry)\s*:/i;
const transformStyle=/(?:^|[;{])\s*(?:transform(?:-origin|-box)?|translate|rotate|scale)\s*:/i;
const zero=[0,0],length=/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?(?:px)?$/i;
export function userLength(value){
  const text=String(value).trim();
  return length.test(text)?parseFloat(text):NaN;
}
function measured(a,key,fallback=0){
  if(a[key]===undefined)return fallback;
  const value=userLength(a[key]);
  if(!Number.isFinite(value))throw Error('排版尺寸需要 SVG 用户单位或 px：'+key);
  return value;
}
function box(points){
  let bounds=null;
  for(const [x,y] of points){
    if(!bounds)bounds=[x,y,x,y];
    else {bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],y);}
  }
  return bounds;
}
export function unionBounds(list){
  return box(list.filter(Boolean).flatMap(([x,y,r,b])=>[[x,y],[r,b]]));
}
function geometry(tag,a,m,tolerance){
  const coords=(x,y)=>[measured(a,x),measured(a,y)],world=points=>box(points.map(p=>at(m,p)));
  if(tag==='rect'||tag==='image') {
    const [x,y]=coords('x','y'),[w,h]=coords('width','height');
    if(w<=0||h<=0)return null;
    const rx=Math.max(0,Math.min(w/2,measured(a,'rx',measured(a,'ry')))),ry=Math.max(0,Math.min(h/2,measured(a,'ry',measured(a,'rx'))));
    if(!rx||!ry)return world([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
    const inner=world([[x+rx,y+ry],[x+w-rx,y+ry],[x+w-rx,y+h-ry],[x+rx,y+h-ry]]);
    const ex=Math.hypot(m[0]*rx,m[2]*ry),ey=Math.hypot(m[1]*rx,m[3]*ry);
    return [inner[0]-ex,inner[1]-ey,inner[2]+ex,inner[3]+ey];
  }
  if(tag==='circle'||tag==='ellipse'){
    const rx=measured(a,tag==='circle'?'r':'rx'),ry=measured(a,tag==='circle'?'r':'ry');
    if(rx<=0||ry<=0)return null;
    const [x,y]=at(m,coords('cx','cy')),ex=Math.hypot(m[0]*rx,m[2]*ry),ey=Math.hypot(m[1]*rx,m[3]*ry);
    return [x-ex,y-ey,x+ex,y+ey];
  }
  if(tag==='line')return world([coords('x1','y1'),coords('x2','y2')]);
  if(tag==='polygon'||tag==='polyline'){
    const values=(a.points??'').trim().match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/ig)??[];
    if(values.length%2)throw Error('多边形点数不成对');
    const points=[];for(let i=0;i<values.length;i+=2)points.push([+values[i],+values[i+1]]);
    return world(points);
  }
  if(tag==='path'){
    const norm=Math.hypot(m[0],m[1],m[2],m[3]);
    if(!norm)return world([zero]);
    const points=contourEdges(a.d??'',tolerance/norm).flat();
    return world(points);
  }
  throw Error('此类型需要浏览器字体或独立视口度量：'+tag);
}

// Complex selectors are retained as possible matches. For plain selectors, unrelated
// geometry rules cannot disable alignment of an ordinary attribute-driven object.
export const simpleSelector=/^(?:[a-z][\w-]*|\*)?(?:[.#][\w-]+)*$/i;
export function selectorMayMatch(selector,tag,a){
  const tail=selector.trim().split(/[\s>+~]+/).at(-1);
  if(!simpleSelector.test(tail))return true;
  const type=tail.match(/^[a-z][\w-]*/i)?.[0];
  if(type&&type!==tag)return false;
  const classes=(a.class??'').split(/\s+/);
  return [...tail.matchAll(/([.#])([\w-]+)/g)].every(([,prefix,name])=>prefix==='#'?name===a.id:classes.includes(name));
}
export function layoutGeometry(model,index,{ids,measure=true}={}){
  const entries=new Map();
  const tolerance=Math.max(model.view[2],model.view[3])*1e-5;
  const rules=[],requested=ids&&new Set(ids),needed=new Set(),affects=measure?geometryStyle:transformStyle;
  function inspect(n){
    if(!Array.isArray(n))return false;
    if(n[0]==='style')for(const rule of n.slice(2).join('').replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]+)\{([^{}]*)\}/g)){
      if(affects.test('{'+rule[2]))rules.push(...rule[1].split(','));
    }
    let wanted=requested?.has(n[1].id);
    for(const child of n.slice(2))if(inspect(child))wanted=true;
    if(wanted)needed.add(n);return wanted;
  }
  inspect(model.source.svg);
  function visit(n,parent,ancestor,instances,collect,whole,root=false){
    if(!Array.isArray(n)||(!whole&&!needed.has(n)))return null;
    const [tag,a]=n;
    if(resources.has(tag)||a.display==='none'||/(?:^|;)\s*display\s*:\s*none\b/i.test(a.style??''))return null;
    const item={id:a.id,node:n,parent,ancestor,group:root||containers.has(tag)};
    if(collect&&a.id&&!root)entries.set(a.id,item);
    try{
      if(a['transform-origin']||affects.test(a.style??'')||rules.some(selector=>selectorMayMatch(selector,tag,a)))throw Error('此对象的几何受 CSS 样式控制');
      const m=mul(parent,parseTransform(a.transform??''));item.matrix=m;
      if(item.group){
        const descendants=whole||Boolean(measure&&requested?.has(a.id));
        const children=n.slice(2).map(child=>visit(child,m,item,instances,collect,descendants));
        const incomplete=children.find(c=>c?.error);if(incomplete)throw Error(incomplete.error);
        item.bounds=unionBounds(children.map(c=>c?.bounds));
      }else if(!measure)return item;
      else if(tag==='use') {
        const id=(a.href??a['xlink:href']??'').slice(1),target=index.get(id);
        if(!target||instances.has(id))throw Error('缺少本地 use 源或引用成环');
        const next=visit(target,mul(m,[1,0,0,1,measured(a,'x'),measured(a,'y')]),null,new Set([...instances,id]),false,true);
        if(next?.error)throw Error(next.error);
        if(!next?.bounds)throw Error('use 目标没有可测范围');
        item.bounds=next.bounds;
      } else item.bounds=geometry(tag,a,m,tolerance);
    }catch(e){item.error=e.message;}
    return item;
  }
  visit(model.source.svg,unit,null,new Set(),true,!requested,true);
  return {entries,tolerance};
}
