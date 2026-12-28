import {at} from './geometry.mjs';
import {triangleArea} from './keyforms.mjs';
import {cageBasis} from './skin-surface.mjs';
import {cageIndex,matchTriangles} from './batch-cage-index.mjs';
import {polygon,intersect} from './triangle-clip.mjs';

function area(mesh){
  const p=mesh.vertices;
  return mesh.triangles.reduce((s,[a,b,c])=>s+Math.abs(triangleArea(p[a],p[b],p[c]))/2,0);
}
function component(points,[i,j,k],u,v,axis){
  const a=points[i][axis];
  return a+u*(points[j][axis]-a)+v*(points[k][axis]-a);
}

// The clipped polygon reuses storage. Consume its first n vertices in visit.
export function visitCommonCells(before,after,visit){
  const {root,cells}=cageIndex({skin:{mesh:before},basis:cageBasis(before)});
  const indices=after.triangles.flat(),items=cells.map(()=>[]);
  matchTriangles(root,after.vertices,indices,items);
  const scratch=polygon(),poly=polygon();
  let shared=0;
  for(const cell of cells)for(const start of items[cell.index]){
    const n=intersect(scratch,poly,cell.inverse,after.vertices,indices,after.vertices,start);
    if(n<3)continue;
    let twice=0;
    for(let j=2;j<n;j++)twice+=Math.abs(triangleArea(poly[0],poly[j-1],poly[j]));
    if(!twice)continue;
    const a=cell.index,b=start/3;
    const [i,j,k]=before.triangles[a],p=before.vertices;
    const size=twice*Math.abs(triangleArea(p[i],p[j],p[k]))/2;
    shared+=size;
    visit(a,b,poly,n,size);
  }
  return shared;
}

// Both poses are affine over each common cell. The norm of their difference
// reaches a maximum at a cell vertex, including intersections of diagonals.
export function materialOverlap(before,after){
  const basis=cageBasis(after),cuts=[];
  const shared=visitCommonCells(before,after,(a,b,poly,n)=>{
    for(let r=0;r<n;r++){
      const [u,v,x,y]=poly[r],rest=[x,y],[s,t]=at(basis[b],rest);
      cuts.push({a,b,u,v,s,t,rest});
    }
  });
  const oldArea=area(before),newArea=area(after);
  function compare(from,to){
    let max=-1,peak;
    for(const cut of cuts){
      const {a,b,u,v,s,t}=cut,A=before.triangles[a],B=after.triangles[b];
      const x=component(from,A,u,v,0),y=component(from,A,u,v,1);
      const px=component(to,B,s,t,0),py=component(to,B,s,t,1);
      const d=(x-px)**2+(y-py)**2;
      if(!Number.isFinite(d))throw Error('网格动作出现非有限坐标');
      if(d<=max)continue;
      max=d;
      peak={rest:cut.rest,from:[x,y],to:[px,py],oldFace:a,newFace:b};
    }
    return peak?{...peak,distance:Math.sqrt(max)}:null;
  }
  return {compare,count:cuts.length,oldArea,newArea,shared};
}
