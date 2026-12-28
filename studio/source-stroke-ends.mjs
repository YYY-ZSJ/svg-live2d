import {sampleRgba} from './exposure-render.mjs';
import {simplifyTrace} from './hair-continuation.mjs';
import {nativeStrokeSampling} from './source-stroke-record.mjs';

const {coveredAlpha,visibleRunPx}=nativeStrokeSampling;
export const minPaintDelta=8;
const probeRadiusPx=1;
export const endpointClearancePx=6;

function alphaRuns(alpha){
  const runs=[];
  for(let i=0;i<alpha.length;){
    if(alpha[i]<coveredAlpha){i++;continue;}
    const start=i++;while(i<alpha.length&&alpha[i]>=coveredAlpha)i++;
    runs.push([start,i-start]);
  }
  return runs;
}

// Compare both black and white mattes so changes on a transparent backdrop count too.
export function paintDelta(before,after,i){
  const k=4*i,a=before[k+3]/255,b=after[k+3]/255;
  let delta=0;
  for(let ch=0;ch<3;ch++){
    const black=before[k+ch]*a-after[k+ch]*b;
    delta=Math.max(delta,Math.abs(black),Math.abs(black+255*(b-a)));
  }
  return delta;
}

function pixelAt(point,grid){
  return [Math.floor((point[0]-grid.x)/grid.step),Math.floor((point[1]-grid.y)/grid.step)];
}

function endpointInk(points,end,grid,front,full,without){
  const origin=end?points.at(-1):points[0],xy=pixelAt(origin,grid);
  if(xy[0]<0||xy[0]>=grid.w||xy[1]<0||xy[1]>=grid.h)return null;
  let walked=0,visible=0,peak=0,paint=null,previous=origin,priorVisible=false;
  for(let i=0;i<points.length;i++){
    const point=points[end?points.length-i-1:i],cell=pixelAt(point,grid);
    const ds=Math.hypot(point[0]-previous[0],point[1]-previous[1])/grid.step;
    walked+=ds;if(walked>endpointClearancePx+visibleRunPx+nativeStrokeSampling.sampleSpacingPx)break;
    let seen=false;
    for(let y=Math.max(0,cell[1]-probeRadiusPx);y<=Math.min(grid.h-1,cell[1]+probeRadiusPx);y++)
      for(let x=Math.max(0,cell[0]-probeRadiusPx);x<=Math.min(grid.w-1,cell[0]+probeRadiusPx);x++){
        const k=y*grid.w+x;if(front[k]>=coveredAlpha)continue;
        const d=paintDelta(full,without,k);if(d<=minPaintDelta)continue;
        seen=true;
        if(d>peak){peak=d;paint=Array.from(full.subarray(k*4,k*4+3));}
      }
    visible=seen&&priorVisible?visible+ds:0;
    if(visible>=visibleRunPx)return {paint,runPx:visible,peakDelta:peak};
    previous=point;priorVisible=seen;
  }
  return null;
}

// Keep the original endpoint neighbourhoods used for visibility and tangent
// estimation. Simplifying a long, gently turning line can rotate both tangents.
function endpointTrace(points,step){
  const radius=(endpointClearancePx+visibleRunPx)*step;
  const outside=p=>q=>Math.hypot(q[0]-p[0],q[1]-p[1])>=radius;
  const a=points.findIndex(outside(points[0])),b=points.findLastIndex(outside(points.at(-1)));
  if(a<0||b<=a)return points;
  return [...points.slice(0,a),...simplifyTrace(points.slice(a,b+1),step/4),...points.slice(b+1)];
}

// A common solid brush is a source property. A gradient, dash or anisotropic
// mapping does not supply a comparable constant paint and width.
function solidBrush(node,[a,b,c,d]){
  const css=getComputedStyle(node),width=parseFloat(css.strokeWidth);
  if(!/^rgba?\(/.test(css.stroke)||!css.strokeWidth.endsWith('px')||!(width>0)||
     css.vectorEffect!=='none'||css.strokeDasharray!=='none')return;
  const x=Math.hypot(a,b),y=Math.hypot(c,d),epsilon=1e-6;
  if(!x||!y||Math.abs(x-y)>epsilon*Math.max(x,y)||Math.abs(a*c+b*d)>epsilon*x*y)return;
  return {color:css.stroke,width:width*(x+y)/2,opacity:css.strokeOpacity};
}

export async function measureSourceEnds(svg,fore,ids,grid,front,geometry,observeOutlines){
  const traces=[],withheld=[],full=await sampleRgba(svg,svg,grid,[svg]);
  for(const id of ids){
    const node=svg.getElementById(id);if(!node)throw Error('源笔触不存在 '+id);
    const path=geometry(node);
    if(path.reason){withheld.push({target:id,reason:path.reason});continue;}
    const removed=await sampleRgba(svg,svg,grid,[svg],[node]);
    const ends=[0,1].map(end=>endpointInk(path.points,end,grid,front,full,removed));
    if(ends.every(e=>!e)){withheld.push({target:id,reason:'两端均缺少可测的连续原画贡献'});continue;}
    const brush=observeOutlines&&solidBrush(node,path.localToRoot);
    const points=observeOutlines?endpointTrace(path.points,grid.step):simplifyTrace(path.points,grid.step/4);
    traces.push({target:id,localToRoot:path.localToRoot,points,ends,...brush&&{brush}});
  }
  const outlines=observeOutlines?await observeOutlines(traces,full):null;
  return {foreground:fore.id,grid,maskRuns:alphaRuns(front),traces,withheld,...(outlines?{outlines}:{}),
    thresholds:{coveredAlpha,visibleRunPx,minPaintDelta,probeRadiusPx,endpointClearancePx}};
}
