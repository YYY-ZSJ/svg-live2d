import {at,smooth} from './geometry.mjs';
import {triangleArea} from './keyforms.mjs';

export function jawOffsets(mesh,root,inverse,space,base,projection){
  const {rx,ry,camera:{origin:[cx,cy]}}=space;
  return mesh.vertices.map(local=>{
    const world=at(root,local);
    const lower=smooth((world[1]-cy)/ry);
    const center=Math.max(0,1-((world[0]-cx)/rx)**2);
    const start=at(base,world),end=at(projection,world);
    const moved=start.map((x,i)=>x+(end[i]-x)*lower*center);
    return at(inverse,moved).map((x,i)=>x-local[i]);
  });
}

// An interpolated pair of edges is (Σ wi ui, Σ wi vi). Its determinant is
// a convex combination of the symmetric cross terms, even between key poses.
function cross(a,b){
  return a[0]*b[3]-a[1]*b[2];
}
export function jawAreaBound(mesh,form){
  const points=form.keys.map(({value})=>mesh.vertices.map((p,i)=>{
    const d=value.offsets?.[i];return d?[p[0]+d[0],p[1]+d[1]]:p;
  }));
  let ratio=Infinity;
  for(const [a,b,c] of mesh.triangles){
    const rest=triangleArea(mesh.vertices[a],mesh.vertices[b],mesh.vertices[c]);
    const edges=points.map(p=>[p[b][0]-p[a][0],p[b][1]-p[a][1],p[c][0]-p[a][0],p[c][1]-p[a][1]]);
    for(let i=0;i<edges.length;i++)for(let j=0;j<=i;j++)
      ratio=Math.min(ratio,(cross(edges[i],edges[j])+cross(edges[j],edges[i]))/(2*rest));
  }
  const scale=[0,1].map(i=>Math.min(...form.keys.map(k=>k.value.scale?.[i]??1)));
  return Math.min(...scale)>0?ratio*scale[0]*scale[1]:0;
}
