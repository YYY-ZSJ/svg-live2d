import {standaloneSourceContours} from './path-subpaths.mjs';
import {relativeSpace} from './exposure-render.mjs';

const hitRadiiPx=[.75,2,4];

export function locateSourceContours(svg,node,point,grid){
  if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite))throw Error('原画点需要两个有限的 SVG 坐标');
  const [x,y]=point,d=node.getAttribute('d'),style=getComputedStyle(node),canFill=style.fill!=='none';
  const ctx=document.createElement('canvas').getContext('2d'),matrix=new DOMMatrix(relativeSpace(svg,node));
  function placed(data){const path=new Path2D();path.addPath(new Path2D(data),matrix);return path;}
  ctx.lineJoin=ctx.lineCap='round';
  const paths=standaloneSourceContours(d),candidates=[];
  for(const [subpath,data] of paths.entries()){
    const shape=placed(canFill?data+' Z':data),inside=canFill&&ctx.isPointInPath(shape,x,y,style.fillRule);
    const near=hitRadiiPx.find(radius=>{ctx.lineWidth=2*radius*grid.step;return ctx.isPointInStroke(shape,x,y);});
    if(inside||near!==undefined)candidates.push({subpath,inside,boundaryWithinPx:near??null});
  }
  candidates.sort((a,b)=>(a.boundaryWithinPx??Infinity)-(b.boundaryWithinPx??Infinity)||a.subpath-b.subpath);
  return {target:node.id,point:[x,y],subpathCount:paths.length,candidates,
    insideCompoundFill:canFill&&ctx.isPointInPath(placed(d),x,y,style.fillRule),maxBoundaryDistancePx:hitRadiiPx.at(-1)};
}
