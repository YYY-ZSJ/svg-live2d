import {minimumFaceArea,signedArea} from './keyforms.mjs';
import {materialSample,sameMaterialPoint} from './material-transfer.mjs';
import {visitCommonCells} from './material-overlap.mjs';

function coverage(mesh){
  const areas=mesh.triangles.map(t=>signedArea(t.map(i=>mesh.vertices[i])));
  const sums=areas.map(()=>0);
  visitCommonCells(mesh,mesh,(a,b,poly,n,size)=>{
    if(a!==b&&size*2>minimumFaceArea)throw Error('保形加密要求静止网格没有自重叠');
  });
  return {
    add(i,area){sums[i]+=area;},
    verify(){
      if(areas.some((area,i)=>Math.abs(area-sums[i])>Math.max(minimumFaceArea,area*1e-8)))
        throw Error('保形加密需要新旧网格覆盖相同的材料范围。改变轮廓时请使用普通迁移');
    }
  };
}

// Intersect the two meshes in rest space. Each new cell lies in a single
// original face, so interpolation AFTER skinning reproduces its affine pose.
export function refineOverlay(before,after){
  const vertices=structuredClone(before.vertices),triangles=[],refinements=structuredClone(before.refinements??[]);
  const old=coverage(before),next=coverage(after),groups=new Map();
  function point(face,[u,v,x,y]){
    const {from,weights}=materialSample(face,[1-u-v,u,v]);
    if(from.length===1)return from[0];
    const key=from.toSorted((a,b)=>a-b).join(','),p=[x,y];
    if(!groups.has(key))groups.set(key,[]);
    const group=groups.get(key),existing=group.find(i=>sameMaterialPoint(vertices[i],p));
    if(existing!==undefined)return existing;
    const vertex=vertices.push(p)-1;
    refinements.push({vertex,from,weights});
    group.push(vertex);
    return vertex;
  }
  visitCommonCells(before,after,(a,b,poly,n,size)=>{
    if(size*2<=minimumFaceArea)return;
    const face=before.triangles[a];
    const ids=[...new Set(poly.slice(0,n).map(p=>point(face,p)))];
    for(let i=2;i<ids.length;i++){
      const tri=[ids[0],ids[i-1],ids[i]],area=signedArea(tri.map(j=>vertices[j]));
      if(area<=minimumFaceArea)throw Error('交点之间距离过小，请调整新网格后重试');
      triangles.push(tri);
      old.add(a,area);next.add(b,area);
    }
  });
  old.verify();next.verify();
  return {vertices,triangles,...refinements.length&&{refinements}};
}
