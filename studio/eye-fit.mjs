import {pathSegments,pointsOf} from './path-data.mjs';
import {centerArc,pointOnArc} from './path-arc.mjs';
const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
export function distanceToChord(p,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
  const t=length?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length)):0;
  return Math.hypot(p[0]-(a[0]+t*dx),p[1]-(a[1]+t*dy));
}
function bezier(poly,tolerance,out,depth=0,strict=false){
  if(poly.slice(1,-1).every(p=>distanceToChord(p,poly[0],poly.at(-1))<=tolerance)){out.push(poly.at(-1));return;}
  if(depth>=14){if(strict)throw Error('曲线已达细分上限，请增大布尔容差');out.push(poly.at(-1));return;}
  let row=poly,left=[row[0]],right=[row.at(-1)];
  while(row.length>1){row=row.slice(1).map((v,i)=>midpoint(row[i],v));left.push(row[0]);right.unshift(row.at(-1));}
  bezier(left,tolerance,out,depth+1,strict);bezier(right,tolerance,out,depth+1,strict);
}
function elliptical(seg,tol,out){
  const arc=centerArc(seg);
  if(!arc){out.push(seg.end);return;}
  const step=2*Math.acos(Math.max(-1,1-tol/Math.max(arc.rx,arc.ry))),n=Math.ceil(Math.abs(arc.extent)/step);
  if(!Number.isFinite(n)||n>65536)throw Error('眼白弧长过大，请增大采样容差');
  for(let i=1;i<n;i++)out.push(pointOnArc(arc,i/n));
  out.push(seg.end);
}
export function segmentPolyline(s,tol,strict=false){
  const pts=[s.from];
  if(s.c1)bezier([s.from,s.c1,s.c2,s.end],tol,pts,0,strict);
  else if(s.q)bezier([s.from,s.q,s.end],tol,pts,0,strict);
  else if(s.arc)elliptical(s,tol,pts);
  else pts.push(s.end);
  return pts;
}
export function contourEdges(d,tol){
  const edges=[];
  for(const s of pathSegments(d)){
    if(s.type==='M')continue;
    const pts=segmentPolyline(s,tol);
    for(let i=1;i<pts.length;i++)edges.push([pts[i-1],pts[i]]);
  }
  return edges;
}
export function fitEye(index,value) {
  const d=index.get(value.aperture)?.[1].d;
  if(!d)throw Error('拟合眼睑需要已选眼白 path');
  const points=pointsOf(d),xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const extent=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
  const tol=value.tolerance??extent*.001;
  if(!Number.isFinite(tol)||tol<=0)throw Error('眼白尺寸或采样容差无效');
  const edges=contourEdges(d,tol),ends=edges.flatMap(([a,b])=>[a[0],b[0]]),min=Math.min(...ends),max=Math.max(...ends);
  const samples=[];
  // Sample slightly inside both corners, where the closed boundary has a well-defined vertical chord.
  for(let i=0;i<=24;i++){
    const x=min+(max-min)*(.001+.998*i/24),crossings=[];
    for(const [a,b] of edges)if((a[0]<=x&&x<b[0])||(b[0]<=x&&x<a[0]))crossings.push(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]));
    if(crossings.length!==2)throw Error('眼白不构成单一横向开口，请指定人工眼睑关键点');
    samples.push([x,Math.min(...crossings),Math.max(...crossings)]);
  }
  const fraction=value.closedFraction??.70;
  if(!Number.isFinite(fraction)||fraction<0||fraction>1)throw Error('闭合位置应在眼白高度的 0–1 之间');
  const keys=[samples[0],samples[12],samples[24]].map(([x,upper,lower])=>[x,upper,upper+fraction*(lower-upper)]);
  const [l,m,r]=keys,linear=l[1]+(r[1]-l[1])*(m[0]-l[0])/(r[0]-l[0]);
  if(Math.abs(m[1]-linear)<tol)m[1]=samples[12][2];
  const {tolerance,closedFraction,...definition}=value;
  return {...definition,restUpper:samples.map(([x,y])=>[x,y]),closedAnchors:keys,
    fit:{method:'vertical-chords-of-source-aperture',tolerance:tol,closedFraction:fraction,source:'inferred-closure'}};
}
