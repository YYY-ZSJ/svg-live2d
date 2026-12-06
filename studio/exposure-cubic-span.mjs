import {at} from './geometry.mjs';
import {cutBezier} from './path-topology.mjs';

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const extend=(a,b,factor)=>a.map((v,i)=>v+factor*(b[i]-v));
const controls=s=>[s.from,s.c1,s.c2,s.end];

// Adjacent de Casteljau pieces share a tangent. Its two handle lengths recover
// their parameter interval ratio. Checking all twelve controls also bounds the curve error.
export function combinedCubic(left,gap,right,toBack,pitch){
  const parts=[left,gap,right];
  if(parts.some(s=>s?.type!=='C'))return null;
  const spans=[1];
  for(let i=1;i<parts.length;i++){
    const a=parts[i-1],b=parts[i],out=distance(a.c2,a.end),enter=distance(b.from,b.c1);
    if(!(out>0&&enter>0))return null;
    spans.push(spans.at(-1)*enter/out);
  }
  const total=spans.reduce((a,b)=>a+b);
  const c=[left.from,extend(left.from,left.c1,total/spans[0]),extend(right.end,right.c2,total/spans[2]),right.end];
  if(!c.flat().every(Number.isFinite))return null;
  const [first,tail]=cutBezier(c,spans[0]/total),[middle,last]=cutBezier(tail,spans[1]/(spans[1]+spans[2]));
  const restored=[first,middle,last];
  const error=Math.max(...parts.flatMap((s,i)=>controls(s).map((p,j)=>distance(at(toBack,p),at(toBack,restored[i][j])))));
  const limit=pitch/100;
  if(error>limit)return null;
  return {curve:{type:'C',command:'C',from:c[0],c1:c[1],c2:c[2],end:c[3]},
    maxControlDeviationInBack:error,controlToleranceInBack:limit};
}
