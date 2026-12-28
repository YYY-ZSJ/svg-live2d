import {cubicLength,cubicSegment,distanceIndex} from './cubic-length.mjs';
import {degrees} from './skeleton-transform.mjs';

// A continuous drawing has anchor, out, in, anchor. An editable incoming
// and outgoing handle at the two ends is useful when opening or closing a loop.
export const isHandle=(guide,i)=>guide.curve==='cubic'&&i%3!==(guide.endHandles?1:0);
export function cubicPoints(guide,p){
  if(!guide.endHandles)return p;
  const curve=p.slice(1,-1);
  if(guide.closed)curve.push(p.at(-1),p[0],p[1]);
  return curve;
}

export function checkCubic(guide){
  const {vertices,endHandles,sampling='arc',lengths}=guide;
  if(endHandles!=null&&typeof endHandles!=='boolean')throw Error('端点手柄开关无效');
  if(endHandles?vertices.length<6||vertices.length%3:(vertices.length-1)%3)
    throw Error('三次导向需要起点及每段两个控制点和一个终点');
  if(!['arc','setup','sampled'].includes(sampling))throw Error('三次导向的弧长模式无效');
  if(lengths!==undefined){
    const n=(cubicPoints(guide,vertices).length-1)/3;
    if(!Array.isArray(lengths)||lengths.length<n||lengths.some((v,i)=>!Number.isFinite(v)||v<=(lengths[i-1]??0)))
      throw Error('静止分段弧长应为正值累加序列');
  }
}

function segments(guide,points){
  const p=cubicPoints(guide,points),out=[];
  for(let i=0;i<p.length-1;i+=3)out.push(cubicSegment(p[i],p[i+1],p[i+2],p[i+3]));
  if(guide.closed&&!guide.endHandles){
    const [x,y]=p.at(-1),dx=(p[0][0]-x)/3,dy=(p[0][1]-y)/3;
    out.push(cubicSegment(p.at(-1),[x+dx,y+dy],[x+2*dx,y+2*dy],p[0]));
  }
  return out;
}

// Optional equally spaced chord tables reproduce animation authored to a
// fixed subdivision count, independent of the native arc length tolerance.
function chords(curve,n){
  let p=curve.point(0),length=0;
  const spans=[];
  for(let i=1;i<=n;i++){
    const q=curve.point(i/n),size=Math.hypot(q[0]-p[0],q[1]-p[1]);
    if(size>0)spans.push({i,start:length,size});
    length+=size;p=q;
  }
  return {length,spans};
}
function sampledLength(curve){
  const length=chords(curve,4).length;
  let table;
  function parameter(distance){
    table??=chords(curve,10);
    const d=distance/length*table.length;
    const {i,start,size}=distanceIndex(table.spans,d);
    return (i-1+(d-start)/size)/10;
  }
  return {length,parameter};
}

function clock(curve,guide,i,rest,tolerance){
  if(guide.sampling==='sampled')return sampledLength(curve);
  if(guide.sampling==='setup'){
    const ends=guide.lengths;
    const length=ends?.[i]!==undefined?ends[i]-(ends[i-1]??0):cubicLength(rest[i],tolerance).length;
    return {length,parameter:d=>d/length};
  }
  return cubicLength(curve,tolerance);
}

export function cubicGuide(guide,points,tolerance=.00001){
  const curves=segments(guide,points),closed=!!guide.closed,intervals=[];
  // Fixed-table and rest-length animation use the initial handle for
  // the first thousandth of a segment. Native arc motion stays continuous.
  const handleUntil=guide.sampling==='sampled'||guide.sampling==='setup' ? .001 : 0;
  const rest=guide.sampling==='setup'?segments(guide,guide.vertices):null;
  let length=0;
  for(const [i,curve] of curves.entries()){
    const arc=clock(curve,guide,i,rest,tolerance/curves.length);
    if(arc.length<=Number.EPSILON)continue;
    intervals.push({curve,parameter:arc.parameter,start:length});
    length+=arc.length;
  }
  if(!length||!Number.isFinite(length))throw Error('路径约束引用的轮廓没有有效弧长');
  function sample(distance){
    const s=closed?((distance%length)+length)%length:distance;
    const d=Math.max(0,Math.min(length,s));
    const {curve,start,parameter}=distanceIndex(intervals,d);
    const t=d===0?0:d===length?1:parameter(d-start);
    const point=curve.point(t),angle=curve.tangent(t<=handleUntil?0:t);
    if(s!==d){point[0]+=Math.cos(angle)*(s-d);point[1]+=Math.sin(angle)*(s-d);}
    return {point,angle:degrees(angle),distance,s};
  }
  return {length,closed,sample,points};
}
