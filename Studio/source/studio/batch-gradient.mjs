import {bezierRoots,bezierValue} from './bezier-polynomial.mjs';
import {pathSegments} from './path-data.mjs';
import {at,invert} from './geometry.mjs';
import {gradientMatrix,paintChain,paintLength} from './svg-dom.mjs';
import {transformStyle} from './vector-layout-geometry.mjs';

// SVG uses curve extrema before transforms and strokes. The conservative
// control hull that allocates atlas space would stretch the paint itself.
export function outlineBox(path){
  const lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
  for(const {type,from,end,c1,c2,q} of typeof path==='string'?pathSegments(path):path){
    if(type==='M')continue;
    for(let j=0;j<2;j++){
      lo[j]=Math.min(lo[j],from[j],end[j]);hi[j]=Math.max(hi[j],from[j],end[j]);
      if(!c1&&!q)continue;
      const v=q?[from[j],q[j],end[j]]:[from[j],c1[j],c2[j],end[j]];
      for(const t of bezierRoots(v.slice(1).map((x,i)=>x-v[i]))){
        const n=bezierValue(v,t);
        lo[j]=Math.min(lo[j],n);hi[j]=Math.max(hi[j],n);
      }
    }
  }
  return [lo[0],lo[1],hi[0]-lo[0],hi[1]-lo[1]];
}

function readStops(chain,unsupported){
  const stops=[];
  let last=0;
  const descriptive=el=>['title','desc','metadata'].includes(el.localName);
  const source=chain.find(el=>![...el.children].every(descriptive));
  if(!source)throw unsupported;
  for(const el of source.children){
    if(descriptive(el))continue;
    if(el.localName!=='stop'||el.childElementCount)throw unsupported;
    const {stopColor,stopOpacity}=getComputedStyle(el);
    const rgb=/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(stopColor);
    if(!rgb||!Number.isFinite(+stopOpacity))throw unsupported;
    const alpha=(rgb[4]??1)*stopOpacity;
    last=Math.min(1,Math.max(last,el.offset.baseVal));
    stops.push([last,'rgba('+rgb.slice(1,4).join(',')+','+alpha+')']);
  }
  return stops;
}

function coordinate(chain,key,relative){
  const el=chain.find(n=>n.localName==='linearGradient'&&n.hasAttribute(key))??chain[0];
  const text=(el.getAttribute(key)??(key==='x2'?'100%':'0')).trim();
  if(!relative&&text.endsWith('%')&&Number.isFinite(paintLength(text,true)))return el[key].baseVal.value;
  return paintLength(text,relative);
}

function linearBrush(chain,unsupported){
  const attr=k=>chain.find(el=>el.hasAttribute(k))?.getAttribute(k);
  const units=attr('gradientUnits')??'objectBoundingBox',relative=units==='objectBoundingBox';
  if(!relative&&units!=='userSpaceOnUse'||(attr('spreadMethod')??'pad')!=='pad')throw unsupported;
  const stops=readStops(chain,unsupported),matrix=gradientMatrix(chain);
  const coords=['x1','y1','x2','y2'].map(k=>coordinate(chain,k,relative));
  if(!coords.every(Number.isFinite)||!matrix.every(Number.isFinite))throw unsupported;
  const [x1,y1,x2,y2]=coords,dx=x2-x1,dy=y2-y1;
  const [u,v]=at(matrix,[x1,y1]),[a,b,c,d]=invert(matrix);
  // A shear or a non-square box acts on the colour lines' normal by
  // the inverse transpose. Only the box can change with the pose.
  const sx=a*dx+b*dy,sy=c*dx+d*dy,length2=dx*dx+dy*dy;
  function create(ctx,box){
    const [x,y,w,h]=relative?box:[0,0,1,1];
    if(!(w>0&&h>0))return 'transparent';
    if(stops.length===1||length2===0)return stops.at(-1)[1];
    const nx=sx/w,ny=sy/h,k=length2/(nx*nx+ny*ny),ox=x+u*w,oy=y+v*h;
    const grad=ctx.createLinearGradient(ox,oy,ox+nx*k,oy+ny*k);
    for(const [offset,color] of stops)grad.addColorStop(offset,color);
    return grad;
  }
  return {relative,create};
}

export function outlineGradient(svg,paint,id){
  if(!paint.includes('url('))return;
  const unsupported=Error('动态轮廓的此种渐变或图案请使用 SVG '+id);
  const ref=/^url\("#([^"]+)"\)$/.exec(paint);
  const g=ref&&svg.getElementById(ref[1]);
  if(g?.localName!=='linearGradient')throw unsupported;
  try{
    const chain=paintChain(svg,g);
    if(chain.at(-1).href?.baseVal)throw unsupported;
    for(const el of chain){
      const css=getComputedStyle(el);
      if(!['linearGradient','radialGradient'].includes(el.localName)||el.ownerSVGElement!==svg||
        transformStyle.test(el.getAttribute('style')??'')||css.colorInterpolation!=='srgb'||
        css.transform!=='none'&&!el.hasAttribute('gradientTransform'))throw unsupported;
    }
    // CSS can override the SVGTransformList without changing its baseVal.
    if(chain.some(el=>el.hasAttribute('gradientTransform'))&&
      [...svg.querySelectorAll('style')].some(n=>transformStyle.test(n.textContent)))throw unsupported;
    return linearBrush(chain,unsupported);
  }catch(e){
    if(e===unsupported)throw e;
    throw Error(unsupported.message+' · '+e.message);
  }
}
