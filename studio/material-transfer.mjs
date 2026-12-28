import {interpolate} from './skin-refinement.mjs';
import {signedArea} from './keyforms.mjs';

const tolerance=1e-8;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export const sameMaterialPoint=(a,b)=>distance(a,b)<=tolerance;

export function materialSample(indices,coords,miss=0){
  const from=[],weights=[];
  coords.forEach((w,i)=>{if(w>1e-10){from.push(indices[i]);weights.push(w);}});
  const sum=weights.reduce((s,w)=>s+w,0);
  return {from,weights:weights.map(n=>n/sum),miss};
}

export function segmentParameter(a,b,p){
  const dx=b[0]-a[0],dy=b[1]-a[1];
  return Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));
}

// Work in rest coordinates. A point outside all faces projects onto an edge,
// never onto a nearby vertex on the other side of a thin piece of artwork.
export function locateMaterial({vertices,triangles},p){
  for(const face of triangles){
    const a=vertices[face[0]],b=vertices[face[1]],c=vertices[face[2]];
    if(p[0]<Math.min(a[0],b[0],c[0])-tolerance||p[0]>Math.max(a[0],b[0],c[0])+tolerance||
      p[1]<Math.min(a[1],b[1],c[1])-tolerance||p[1]>Math.max(a[1],b[1],c[1])+tolerance)continue;
    const area=signedArea([a,b,c]);
    const u=signedArea([p,b,c])/area,v=signedArea([a,p,c])/area,w=1-u-v;
    if(Math.min(u,v,w)>=-1e-10)return materialSample(face,[u,v,w]);
  }
  let nearest;
  for(const face of triangles){
    for(let j=0;j<3;j++){
      const i=face[j],k=face[(j+1)%3],q=vertices[i],r=vertices[k];
      const t=segmentParameter(q,r,p);
      const miss=Math.hypot(q[0]+t*(r[0]-q[0])-p[0],q[1]+t*(r[1]-q[1])-p[1]);
      if(!nearest||miss<nearest.miss)nearest=materialSample([i,k],[1-t,t],miss);
    }
  }
  if(!nearest)throw Error('材料面为空，无法映射');
  return nearest;
}

export function transferMap(source,points,maxDistance=0,{keepPrefix=false}={}){
  if(!Number.isFinite(maxDistance)||maxDistance<0)throw Error('最大投射距离需要非负数');
  // A cut can have distinct vertices at the same rest position. When
  // retopology keeps every old address, only appended points need lookup.
  const same=keepPrefix&&source.vertices.every(([x,y],i)=>points[i]?.[0]===x&&points[i][1]===y);
  const rows=points.map((p,i)=>same&&i<source.vertices.length?{from:[i],weights:[1],miss:0}:locateMaterial(source,p));
  const outside=rows.filter(row=>row.miss>tolerance);
  const distance=outside.reduce((d,r)=>Math.max(d,r.miss),0);
  if(distance>maxDistance+tolerance)throw Error(outside.length+' 点在原网格外，最大距离 '+distance.toFixed(5)+'，超出允许的投射距离');
  const vectors=values=>rows.map(({from,weights})=>interpolate(values,from,weights));
  const scalars=values=>rows.map(({from,weights})=>from.reduce((s,id,j)=>s+values[id]*weights[j],0));
  return {rows,vectors,scalars,outside:outside.length,distance};
}
