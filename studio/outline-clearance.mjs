import {at} from './geometry.mjs';
import {segmentPolyline,distanceToChord} from './eye-fit.mjs';

const maxSegmentChecks=20_000_000;

// The flatness test runs in local units. The Frobenius norm bounds the
// displacement after a scale, skew, reflection or rotation into the artboard.
export function traceContour(part,matrix,tolerance){
  const flatness=tolerance/(8*Math.hypot(...matrix.slice(0,4)));
  const edges=[];
  let a=at(matrix,part.start.end),area=0;
  const start=a,bounds=[...a,...a];
  for(const [j,s] of part.edges.entries()){
    for(const p of segmentPolyline(s,flatness,true).slice(1)){
      const b=at(matrix,p);
      if(b[0]===a[0]&&b[1]===a[1])continue;
      if(!b.every(Number.isFinite))throw Error('子路径坐标不可测');
      for(let i=0;i<2;i++){
        bounds[i]=Math.min(bounds[i],b[i]);
        bounds[i+2]=Math.max(bounds[i+2],b[i]);
      }
      edges.push({a,b,segment:part.edgesStart+j});
      area+=(a[0]-start[0])*(b[1]-start[1])-(a[1]-start[1])*(b[0]-start[0]);
      a=b;
    }
  }
  const closed=part.closed||a[0]===start[0]&&a[1]===start[1];
  return {edges,bounds,closed,area:area/2};
}

function distance(p,outer){
  let gap=Infinity,inside=false,index;
  for(const {a,b,segment} of outer){
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<a[0]+(p[1]-a[1])*(b[0]-a[0])/(b[1]-a[1]))inside=!inside;
    const d=distanceToChord(p,a,b);
    if(d<gap){gap=d;index=segment;}
  }
  return {p,gap:inside?gap:-gap,index};
}

// Signed distance to a closed boundary is 1-Lipschitz. Even with both ends
// inside, the middle of a long straight edge can cross a concavity.
export function contourClearance(outer,inner,tolerance){
  if(!outer.closed||!inner.closed)throw Error('内外圈都需要闭合');
  if(!outer.area||!inner.area)throw Error('内外圈不能退化');
  const precision=tolerance/4;
  let closest,probes=0;
  function probe(p,edge){
    if(++probes*outer.edges.length>maxSegmentChecks)throw Error('轮廓检查过密，请增大 tolerance 或拆分复杂轮廓');
    const r=distance(p,outer.edges);
    if(!closest||r.gap<closest.gap)closest={...r,edge};
    return r;
  }
  function refine(a,b,edge){
    const length=Math.hypot(b.p[0]-a.p[0],b.p[1]-a.p[1]);
    const lower=(a.gap+b.gap-length)/2;
    if(lower>=closest.gap-precision)return;
    const p=[(a.p[0]+b.p[0])/2,(a.p[1]+b.p[1])/2];
    if(p.every((v,i)=>v===a.p[i])||p.every((v,i)=>v===b.p[i]))throw Error('轮廓距离超出数值精度');
    const mid=probe(p,edge);
    refine(a,mid,edge);refine(mid,b,edge);
  }
  const first=inner.edges[0];
  let prior=probe(first.a,first.segment);
  for(const edge of inner.edges){
    const current=probe(edge.b,edge.segment);
    refine(prior,current,edge.segment);
    prior=current;
  }
  const {gap,index,edge,p}=closest;
  return {gap,state:gap<-tolerance?'outside':gap>tolerance?'inside':'edge',
    segments:[index,edge],point:p,opposite:Math.sign(outer.area)!==Math.sign(inner.area)};
}
