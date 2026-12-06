import {pathSegments} from './path-data.mjs';
import {distanceToChord,segmentPolyline} from './eye-fit.mjs';

function activeClip(svg,el){
  const match=/^url\(["']?[^#)]*#([^'"\s)]+)["']?\)$/.exec(getComputedStyle(el).clipPath);
  const clip=match&&svg.getElementById(match[1]);
  return clip?.localName==='clipPath'?clip:null;
}

function transform(node){
  const css=getComputedStyle(node),value=css.transform;
  if(value==='none')return new DOMMatrix();
  if(css.transformOrigin.split(' ').some(v=>parseFloat(v)!==0))throw Error('带非零 CSS 变换原点的裁剪请在源画布编辑');
  const typed=node.computedStyleMap?.().get('transform');
  let m;
  try{m=typed?.toMatrix?.()??new DOMMatrix(value);}catch{m=new DOMMatrix(value);}
  if(!m.is2D)throw Error('三维 CSS 剪裁变换无法在此二维实例上反算');
  return m;
}

function sourceOf(svg,member){
  if(member.localName==='path')return member;
  if(member.localName!=='use')return null;
  const href=member.getAttribute('href')??member.getAttributeNS('http://www.w3.org/1999/xlink','href');
  return href?.startsWith('#')?svg.getElementById(href.slice(1)):null;
}

// Source coordinates are mapped into this one recipient of a reusable resource. A path
// referenced from elsewhere contributes its own transform, excluding its drawing ancestors.
export function clipLocalMap(svg,sourceId,instance){
  const owner=svg.getElementById(instance.owner),member=svg.getElementById(instance.member);
  const clip=owner&&activeClip(svg,owner),source=member&&sourceOf(svg,member);
  if(!clip||member?.parentElement!==clip||source?.id!==sourceId)throw Error('所选裁剪实例已改变，请在舞台重新定位边界');
  let m=transform(clip);
  if(clip.getAttribute('clipPathUnits')==='objectBoundingBox'){
    const b=owner.getBBox();
    if(!(b.width>0&&b.height>0))throw Error('着色对象的包围盒已退化');
    m=m.translate(b.x,b.y).scale(b.width,b.height);
  }
  m=m.multiply(transform(member));
  if(member!==source)m=m.translate(member.x.baseVal.value,member.y.baseVal.value).multiply(transform(source));
  if(!Number.isFinite(m.inverse().a))throw Error('裁剪实例的变换已退化');
  return m;
}

function distance(d,space,point){
  let near=Infinity;
  for(const s of pathSegments(d)){
    if(s.type==='M')continue;
    try{
      const a=space.screen(s.from),b=space.screen([s.from[0]+1,s.from[1]]),c=space.screen([s.from[0],s.from[1]+1]);
      const scale=Math.max(Math.hypot(b[0]-a[0],b[1]-a[1],c[0]-a[0],c[1]-a[1]),.0001);
      const poly=segmentPolyline(s,.35/scale).map(p=>space.screen(p));
      for(let i=1;i<poly.length;i++)near=Math.min(near,distanceToChord(point,poly[i-1],poly[i]));
    }catch{/* A partially covered contour can extend beyond a posed cage. */}
  }
  return near;
}

export function clipContourCandidates(svg,index,paint,point,spaceFor){
  if(!index.has(paint))throw Error('请选择当前工程中的着色对象');
  if(point!==undefined&&(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite)))throw Error('舞台坐标需要两个有限 CSS 像素值');
  const result=[];
  for(let owner=svg.getElementById(paint);owner;owner=owner.parentElement){
    const clip=index.has(owner.id)&&activeClip(svg,owner);
    if(clip&&index.has(clip.id))for(const member of clip.children){
      const source=sourceOf(svg,member);
      if(source?.localName!=='path'||!index.has(member.id)||!index.has(source.id))continue;
      const instance={owner:owner.id,member:member.id},row={source:source.id,clip:clip.id,...instance};
      if(point){
        try{
          const dist=distance(source.getAttribute('d'),spaceFor(source.id,instance),point);
          if(Number.isFinite(dist))row.distancePx=dist;else row.issue='当前材料网格没有覆盖可定位的裁剪边';
        }catch(error){row.issue=error.message;}
      }
      result.push(row);
    }
    if(owner===svg)break;
  }
  return point?result.sort((a,b)=>(a.distancePx??Infinity)-(b.distancePx??Infinity)):result;
}
