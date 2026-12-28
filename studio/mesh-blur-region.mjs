import {pathSegments} from './path-data.mjs';
import {userLength,paintLength} from './svg-dom.mjs';

// Filter Effects §8. The primitive cannot contribute outside this rectangle.
export function blurBox(filter,{x,y,width,height}){
  const units=filter.getAttribute('filterUnits')??'objectBoundingBox';
  const relative=units==='objectBoundingBox';
  if(!relative&&units!=='userSpaceOnUse')return null;
  const read=(name,fallback)=>paintLength((filter.getAttribute(name)??fallback).trim(),relative);
  const w=read('width','120%'),h=read('height','120%');
  if(!(w>0&&h>0)||relative&&!(width>0&&height>0))return null;
  const left=read('x','-10%'),top=read('y','-10%');
  const x0=relative?x+left*width:left,y0=relative?y+top*height:top;
  const box=[x0,y0,x0+(relative?w*width:w),y0+(relative?h*height:h)];
  return box.every(Number.isFinite)&&box[2]>box[0]&&box[3]>box[1]?box:null;
}

// Retain the original compound path, paint server and filter. A single blur on
// transparent edges spreads each island locally. Eight deviations leave less
// than 2e-15 of the kernel outside either axis, before the device-pixel guard.
const support=8,maxIslands=32;
function blurIslands(filter,blur,d){
  if((filter.getAttribute('primitiveUnits')??'userSpaceOnUse')!=='userSpaceOnUse'||
    (blur.getAttribute('edgeMode')??'none')!=='none'||filter.hasAttribute('filterRes'))return;
  const moves=d?.match(/[mM]/g);
  if(!moves||moves.length<2||moves.length>maxIslands||/[Aa]/.test(d))return;
  const values=blur.getAttribute('stdDeviation')?.trim().split(/\s*,\s*|\s+/);
  if(!values||values.length>2||values.some(v=>!(userLength(v)>=0)||!Number.isFinite(Number(v))))return;
  const dx=Number(values[0])*support,dy=Number(values.at(-1))*support;
  const boxes=[];
  let segments;
  try{segments=pathSegments(d);}catch{return;}
  for(const s of segments){
    if(s.type==='M')boxes.push([Infinity,Infinity,-Infinity,-Infinity]);
    const b=boxes.at(-1);
    if(!b)return;
    for(const p of [s.end,s.c1,s.c2,s.q])if(p){
      b[0]=Math.min(b[0],p[0]-dx);b[1]=Math.min(b[1],p[1]-dy);
      b[2]=Math.max(b[2],p[0]+dx);b[3]=Math.max(b[3],p[1]+dy);
    }
  }
  return boxes;
}

export function localBlur(svg,path,css){
  const match=/^url\(\s*(["']?)#([^()'"\s]+)\1\s*\)$/i.exec(css.filter);
  const filter=match&&svg.getElementById(match[2]);
  if(filter?.localName!=='filter'||filter.hasAttribute('style')||filter.hasAttribute('href')||
    filter.hasAttribute('xlink:href')||
    filter.childElementCount!==1||css.vectorEffect!=='none'||svg.querySelector('animate,animateMotion,animateTransform,set'))return null;
  const blur=filter.firstElementChild;
  if(blur.localName!=='feGaussianBlur'||blur.childElementCount||
    !['SourceGraphic','SourceAlpha'].includes(blur.getAttribute('in')??'SourceGraphic'))return null;
  const box=blurBox(filter,path.getBBox());
  if(!box)return null;
  const islands=css.stroke==='none'?blurIslands(filter,blur,path.getAttribute('d')):undefined;
  return {box,pad:0,blur:true,islands};
}