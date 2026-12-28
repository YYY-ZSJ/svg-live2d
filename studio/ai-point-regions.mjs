import {checkedRegion} from './ai-objects.mjs';
import {at} from './geometry.mjs';

export function pointBox(region){
  const [x,y,w,h]=checkedRegion(region);
  if(!Number.isFinite(x+w)||!Number.isFinite(y+h))throw Error('选框超出可表示范围');
  return [x,y,x+w,y+h];
}

export function pointBoxes(regions){
  if(!Array.isArray(regions)||!regions.length||regions.length>24)
    throw Error('points.regions 需要 1 至 24 个原画框');
  return regions.map(pointBox);
}

export function coversPoint([left,top,right,bottom],x,y){
  return x>=left&&x<=right&&y>=top&&y<=bottom;
}

export function matchingBoxes(boxes,x,y){
  if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('控制点超出可表示范围');
  const hits=[];
  for(let i=0;i<boxes.length;i++)if(coversPoint(boxes[i],x,y))hits.push(i);
  return hits;
}

export function countRegions(points,matrix,{boxes,kind}){
  const pointCounts=boxes.map(()=>0);
  let overlap=0;
  for(const point of points){
    if(kind&&point.kind!==kind)continue;
    const [x,y]=at(matrix,[point.x,point.y]);
    const hits=matchingBoxes(boxes,x,y);
    for(const i of hits)pointCounts[i]++;
    if(hits.length>1)overlap++;
  }
  return {pointCounts,overlap};
}