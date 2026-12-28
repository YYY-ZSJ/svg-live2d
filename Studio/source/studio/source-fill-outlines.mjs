import {hasLocalClip,sampleRgba} from './exposure-render.mjs';
import {simplifyTrace} from './hair-continuation.mjs';
import {endpointClearancePx,minPaintDelta,paintDelta} from './source-stroke-ends.mjs';
import {nativeStrokeSampling} from './source-stroke-record.mjs';

const definitions='defs,clipPath,mask,pattern,symbol,marker';
const maxFillCandidates=96,edgeTolerancePx=1;
export function sourceEffect(el){
  for(let n=el;n&&n.namespaceURI===el.namespaceURI;n=n.parentElement){
    const s=getComputedStyle(n);
    if(s.filter!=='none'||s.mixBlendMode!=='normal')return true;
  }
  return false;
}
export function edgeNeighborhood(p,grid,r,predicate){
  const cx=Math.floor((p[0]-grid.x)/grid.step),cy=Math.floor((p[1]-grid.y)/grid.step);
  for(let y=Math.max(0,cy-r);y<=Math.min(grid.h-1,cy+r);y++)
    for(let x=Math.max(0,cx-r);x<=Math.min(grid.w-1,cx+r);x++){
      if((x-cx)**2+(y-cy)**2<=r*r&&predicate(y*grid.w+x))return true;
    }
  return false;
}

export async function sourceFillOutlines(svg,fore,traces,full,front,grid,{boxInSvg,subpaths,flatten,reused,cssOwnsGeometry}){
  const tips=[];
  for(const t of traces)for(const [side,seen] of t.ends.entries()){
    const point=t.points[side?t.points.length-1:0];
    if(!seen||!edgeNeighborhood(point,grid,endpointClearancePx,i=>front[i]>=nativeStrokeSampling.coveredAlpha))continue;
    const css=getComputedStyle(svg.getElementById(t.target)),[a,b,c,d]=t.localToRoot;
    const halfWidth=Number.parseFloat(css.strokeWidth)*Math.max(Math.hypot(a,b),Math.hypot(c,d))/(2*grid.step);
    if(css.vectorEffect!=='non-scaling-stroke'&&Number.isFinite(halfWidth))tips.push({id:t.target,side,point,halfWidth});
  }
  const rows=[],withheld=[];
  if(new Set(tips.map(t=>t.id)).size<2)return {rows,withheld};
  let checked=0;
  for(const n of svg.querySelectorAll('path[id]')){
    if(fore.contains(n)||n.closest(definitions)||!(n.compareDocumentPosition(fore)&Node.DOCUMENT_POSITION_FOLLOWING)||
      getComputedStyle(n).fill==='none'||reused(n,svg)||sourceEffect(n))continue;
    const [l,t,r,b]=boxInSvg(svg,n);
    const near=tips.filter(({point:[x,y],halfWidth})=>{const pad=(edgeTolerancePx+halfWidth)*grid.step;
      return x>=l-pad&&x<=r+pad&&y>=t-pad&&y<=b+pad;});
    if(new Set(near.map(s=>s.id)).size<2)continue;
    if(++checked>maxFillCandidates)throw Error('前件附近有超过 '+maxFillCandidates+' 个独立源色片，请缩小取景');
    const source=n.getAttribute('d');if(!source)continue;
    if(hasLocalClip(svg,n)||cssOwnsGeometry(n)){withheld.push({id:n.id,reason:'裁剪、遮罩或 CSS 几何需要独立核对色片边界'});continue;}
    const fragments=subpaths(source);
    let without;
    for(const [subpath,segments] of fragments.entries()){
      // SVG filling implicitly closes each subpath, including subpaths without an explicit Z.
      const ring=segments.at(-1).type==='Z'?segments:[...segments,{type:'Z',command:'Z',end:segments[0].end}];
      let points;
      try{points=flatten(svg,n,ring,grid).points;}catch(e){withheld.push({id:n.id,subpath,reason:e.message});continue;}
      if(points.length<3)continue;
      const onEdge=near.filter(({point:[x,y],halfWidth})=>points.some(p=>Math.hypot(p[0]-x,p[1]-y)<=(edgeTolerancePx+halfWidth)*grid.step));
      if(new Set(onEdge.map(s=>s.id)).size<2)continue;
      without??=await sampleRgba(svg,svg,grid,[svg],[n]);
      const ends=onEdge.filter(({point,halfWidth})=>edgeNeighborhood(point,grid,Math.ceil(halfWidth+endpointClearancePx),i=>
        front[i]<nativeStrokeSampling.coveredAlpha&&paintDelta(full,without,i)>minPaintDelta));
      if(new Set(ends.map(s=>s.id)).size>=2)rows.push({source:n.id,subpath,ends:ends.map(s=>({target:s.id,side:s.side,inkHalfWidthPx:s.halfWidth})),points:simplifyTrace(points,grid.step/4)});
    }
  }
  return {rows,withheld};
}
