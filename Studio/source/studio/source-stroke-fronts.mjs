import {at} from './geometry.mjs';
import {relativeSpace,sampleAlpha} from './exposure-render.mjs';
import {pathSegments} from './path-data.mjs';
import {endpointClearancePx} from './source-stroke-ends.mjs';
import {nativeStrokeSampling} from './source-stroke-record.mjs';
import {edgeNeighborhood,sourceEffect} from './source-fill-outlines.mjs';

const definitions='defs,mask,clipPath,pattern,symbol,marker';
const maxMasks=160,maxReports=6;
const shapes='g,path,rect,ellipse,circle,polygon,polyline';
const covered=(alpha,grid,x,y)=>x>=0&&x<grid.w&&y>=0&&y<grid.h&&alpha[y*grid.w+x]>=nativeStrokeSampling.coveredAlpha;

function strokeEnds(svg,grid,reused){
  const ends=[];
  for(const node of svg.querySelectorAll('path[id]')){
    const css=getComputedStyle(node),d=node.getAttribute('d');
    if(node.closest(definitions)||!d||css.fill!=='none'||css.stroke==='none'||reused(node,svg))continue;
    const commands=pathSegments(d);if(commands.some(s=>s.type==='Z')||commands.filter(s=>s.type==='M').length!==1)continue;
    const len=node.getTotalLength(),matrix=relativeSpace(svg,node);
    const scale=Math.max(Math.hypot(matrix[0],matrix[1]),Math.hypot(matrix[2],matrix[3]));
    if(!(len>0&&scale>0))continue;
    const offset=Math.min(len/2,endpointClearancePx*grid.step/scale);
    function sample(distance){const p=node.getPointAtLength(distance);return at(matrix,[p.x,p.y]);}
    for(const end of [0,1]){
      const p=sample(end?len:0),q=sample(end?len-offset:offset);
      const dx=p[0]-q[0],dy=p[1]-q[1],n=Math.hypot(dx,dy);if(n<1e-8)continue;
      ends.push({node,end,p,dir:[dx/n,dy/n]});
    }
  }
  return ends;
}

function enters(front,grid,e){
  const x=(e.p[0]-grid.x)/grid.step,y=(e.p[1]-grid.y)/grid.step,[dx,dy]=e.dir;
  let before=false,after=false;
  for(let d=0;d<=endpointClearancePx;d+=nativeStrokeSampling.sampleSpacingPx){
    before ||= !covered(front,grid,Math.floor(x-d*dx),Math.floor(y-d*dy));
    after ||= covered(front,grid,Math.floor(x+d*dx),Math.floor(y+d*dy));
  }
  return before&&after;
}

export async function discoverStrokeFronts(svg,grid,{boxInSvg,reused,authoredOutlines=false}){
  const ends=strokeEnds(svg,grid,reused),rows=[],unique=new Map();let checked=0;
  for(const node of svg.querySelectorAll(shapes)){
    if(!node.id||node.closest(definitions)||reused(node,svg)||authoredOutlines&&sourceEffect(node))continue;
    if(node.localName!=='g'&&getComputedStyle(node).fill==='none')continue;
    const [l,t,r,b]=boxInSvg(svg,node),pad=endpointClearancePx*grid.step;
    const nearby=ends.filter(e=>!node.contains(e.node)&&(e.node.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING)&&
      e.p[0]>=l-pad&&e.p[0]<=r+pad&&e.p[1]>=t-pad&&e.p[1]<=b+pad);
    if(new Set(nearby.map(e=>e.node)).size<2)continue;
    if(++checked>maxMasks)throw Error('整图需要检查的前件超过 '+maxMasks+' 个，请使用指定前件检查');
    const alpha=await sampleAlpha(svg,svg,grid,[node]);
    const hits=nearby.filter(e=>enters(alpha,grid,e)||authoredOutlines&&
      edgeNeighborhood(e.p,grid,endpointClearancePx,i=>alpha[i]>=nativeStrokeSampling.coveredAlpha)&&
      edgeNeighborhood(e.p,grid,endpointClearancePx,i=>alpha[i]<nativeStrokeSampling.coveredAlpha));
    const targets=new Set(hits.map(e=>e.node));
    if(targets.size<2)continue;
    const coveredMask=alpha.map(a=>a>=nativeStrokeSampling.coveredAlpha?1:0);
    const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',coveredMask));
    const maskHash=Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
    const endpoints=hits.map(e=>[e.node.id,e.end]);
    const signature=maskHash+JSON.stringify(endpoints);
    if(unique.has(signature)){unique.get(signature).equivalentPaint.push(node.id);continue;}
    const row={foreground:node.id,equivalentPaint:[],maskHash,sourceEnds:endpoints,distinctStrokes:targets.size,
               maskPixels:coveredMask.reduce((a,b)=>a+b,0)};
    rows.push(row);unique.set(signature,row);
  }
  // Stable drawing order breaks display ties only. Equally supported explanations remain explicit.
  rows.sort((a,b)=>b.distinctStrokes-a.distinctStrokes||b.sourceEnds.length-a.sourceEnds.length);
  return {sourceEnds:ends.length,checkedMasks:checked,rankedFronts:rows,inspectedFronts:rows.slice(0,maxReports).map(r=>r.foreground)};
}
