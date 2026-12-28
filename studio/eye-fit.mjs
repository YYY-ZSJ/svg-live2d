import {at,closedLidMatrix} from './geometry.mjs';
import {bezierParameter,curveValid} from './value-curve.mjs';
import {bezierValue} from './bezier-polynomial.mjs';
import {shapePath} from './mesh-shape-path.mjs';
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
// A moving lid needs the actual upper edge. Elevate a Q to C for the
// monotone x solver. Curves that double back use the existing polyline path.
function ordinate(s){
  const start=s.from[0],span=s.end[0]-start;
  if(!(s.q||s.c1)||!span)return;
  const x=p=>(p[0]-start)/span;
  const x1=s.q?x(s.q)*2/3:x(s.c1),x2=s.q?x1+1/3:x(s.c2);
  if(!curveValid([x1,0,x2,1]))return;
  const y=s.q?[s.from[1],s.q[1],s.end[1]]:[s.from[1],s.c1[1],s.c2[1],s.end[1]];
  return px=>bezierValue(y,bezierParameter((px-start)/span,x1,x2));
}
export function contourEdges(d,tol){
  return collectEdges(d,tol,false);
}
function collectEdges(d,tol,live){
  const edges=[];
  for(const s of pathSegments(d)){
    if(s.type==='M')continue;
    const y=live&&ordinate(s);
    if(y){edges.push([s.from,s.end,y]);continue;}
    const pts=segmentPolyline(s,tol);
    for(let i=1;i<pts.length;i++)edges.push([pts[i-1],pts[i]]);
  }
  return edges;
}
export function aperturePath(node){
  if(node?.[0]==='path')return node[1].d;
  if(node?.[0]==='ellipse'||node?.[0]==='circle')return shapePath(node[0],node[1]);
}

// 按角度等距采样，给陡峭的内外眼角多留一些控制点。
function ovalSamples(xs,ys){
  const left=Math.min(...xs),top=Math.min(...ys);
  const rx=(Math.max(...xs)-left)/2,ry=(Math.max(...ys)-top)/2;
  return Array.from({length:25},(_,i)=>{
    const angle=Math.PI*i/24,dy=ry*Math.sin(angle);
    return [left+rx*(1-Math.cos(angle)),top+ry-dy,top+ry+dy];
  });
}

export function apertureSamples(d,tol,{steps=24,live=false}={}){
  const edges=collectEdges(d,tol,live);
  let min=Infinity,max=-Infinity;
  for(const [a,b] of edges){
    min=Math.min(min,a[0],b[0]);
    max=Math.max(max,a[0],b[0]);
  }
  const samples=[];
  // Sample slightly inside both corners, where the closed boundary has a well-defined vertical chord.
  for(let i=0;i<=steps;i++){
    const x=min+(max-min)*(.001+.998*i/steps),crossings=[];
    for(const [a,b,y] of edges){
      if((a[0]<=x&&x<b[0])||(b[0]<=x&&x<a[0]))crossings.push(y?y(x):a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]));
    }
    if(live&&crossings.length<2)continue;
    if(!live&&crossings.length!==2)throw Error('眼白不构成单一横向开口，请指定人工眼睑关键点');
    samples.push([x,Math.min(...crossings),Math.max(...crossings)]);
  }
  return samples;
}

// A nearly straight centre can send the rest of the lid far beyond the sclera.
// Keep the original centre when it fits. Otherwise try the most distinct bends first.
function closure(samples,fraction,tol){
  const anchor=([x,y,lower])=>[x,y,y+fraction*(lower-y)];
  const left=anchor(samples[0]),right=anchor(samples.at(-1));
  const bend=([x,y])=>Math.abs(y-(left[1]+(right[1]-left[1])*(x-left[0])/(right[0]-left[0])));
  const middle=samples[(samples.length-1)/2],centre=anchor(middle);
  if(bend(centre)<tol)centre[1]=middle[2];
  const alternatives=samples.slice(1,-1).map(anchor).sort((a,b)=>bend(b)-bend(a));
  for(const point of [centre,...alternatives]){
    if(bend(point)<tol)continue;
    const keys=[left,point,right],closed=closedLidMatrix(keys);
    if(samples.every(([x,top,bottom])=>{
      const y=at(closed,[x,top])[1];
      return y>=top-tol&&y<=bottom+tol;
    }))return keys;
  }
  throw Error('闭合线会越出眼白，请指定人工眼睑关键点');
}

export function fitEye(index,value) {
  const node=index.get(value.aperture),d=aperturePath(node);
  if(!d)throw Error('拟合眼睑需要眼白 path、ellipse 或 circle');
  const points=pointsOf(d),xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const extent=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
  const tol=value.tolerance??extent*.001;
  if(!Number.isFinite(tol)||tol<=0)throw Error('眼白尺寸或采样容差无效');
  const samples=node[0]==='path'?apertureSamples(d,tol):ovalSamples(xs,ys);
  const fraction=value.closedFraction??.70;
  if(!Number.isFinite(fraction)||fraction<0||fraction>1)throw Error('闭合位置应在眼白高度的 0–1 之间');
  const keys=closure(samples,fraction,tol);
  const {tolerance,closedFraction,...definition}=value;
  return {...definition,restUpper:samples.map(([x,y])=>[x,y]),closedAnchors:keys,
    fit:{method:'vertical-chords-of-source-aperture',tolerance:tol,closedFraction:fraction,source:'inferred-closure'}};
}
