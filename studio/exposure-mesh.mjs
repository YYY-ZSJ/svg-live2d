import {triangleFrame as frame,at,invert,mul} from './geometry.mjs';

const tolerance=1e-8;
export {tolerance as inverseTolerance};
const det=m=>m[0]*m[3]-m[1]*m[2];
const inside=(inverse,p)=>{const [u,v]=at(inverse,p);return u>=-tolerance&&v>=-tolerance&&u+v<=1+tolerance;};
const close=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<=tolerance*
  Math.max(1,Math.abs(a[0]),Math.abs(a[1]),Math.abs(b[0]),Math.abs(b[1]));

function triangle(points) {
  const matrix=frame(points),[a,b,c]=points;
  if(!Number.isFinite(det(matrix))||Math.abs(det(matrix))<=tolerance)throw Error('后件网格存在退化三角形，无法得到唯一材料坐标');
  return {points,matrix,inverse:invert(matrix),minX:Math.min(a[0],b[0],c[0]),maxX:Math.max(a[0],b[0],c[0]),
    minY:Math.min(a[1],b[1],c[1]),maxY:Math.max(a[1],b[1],c[1])};
}

function projection(axis,p){
  return (axis.dy*(p[0]-axis.x)-axis.dx*(p[1]-axis.y))/axis.length;
}

// On an edge normal, both endpoints project to zero. Compute each triangle's
// interval once and reuse it for every neighbouring triangle in the sweep.
function edgeAxes(points){
  return points.map(([x,y],i)=>{
    const p=points[(i+1)%3],dx=p[0]-x,dy=p[1]-y;
    const axis={x,y,dx,dy,length:Math.hypot(dx,dy)};
    const other=projection(axis,points[(i+2)%3]);
    axis.min=Math.min(0,other);axis.max=Math.max(0,other);
    return axis;
  });
}

function intersect(a,b,firstAxes,secondAxes) {
  let tangent=false;
  for(let i=0;i<6;i++){
    const axis=i<3?firstAxes[i]:secondAxes[i-3],points=i<3?b.points:a.points;
    const x=projection(axis,points[0]),y=projection(axis,points[1]),z=projection(axis,points[2]);
    const width=Math.min(axis.max,Math.max(x,y,z))-Math.max(axis.min,Math.min(x,y,z));
    if(width < -tolerance)return false;
    tangent ||= width<=tolerance;
  }
  if(!tangent)return true;
  for(const [first,second] of [[a,b],[b,a]])for(let j=0;j<3;j++){
    const p=first.points[j];
    if(inside(second.inverse,p)&&!close(first.source[j],at(second.toMaterial,p)))return true;
  }
  return false;
}

function assertUnique(cells) {
  const sorted=[...cells].sort((a,b)=>a.minX-b.minX);
  const axes=sorted.map(c=>edgeAxes(c.points));
  for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length;j++){
    const a=sorted[i],b=sorted[j];
    if(b.minX>a.maxX+tolerance)break;
    if(b.minY>a.maxY+tolerance||a.minY>b.maxY+tolerance)continue;
    if(intersect(a,b,axes[i],axes[j]))throw Object.assign(Error('后件三角片重叠或接触位置具有多个材料坐标，拒绝补全'),
      {faces:[cells.indexOf(a),cells.indexOf(b)].sort((x,y)=>x-y)});
  }
}

export function inverseSurfaceMap(map,folds=[]) {
  if(folds.length)throw Error('后件网格折叠，拒绝逆向推定补片');
  const cells=map.triangles.map(indices=>{
    const source=indices.map(i=>map.source[i]),dest=triangle(indices.map(i=>map.svg[i]));
    const bind=triangle(source),toMaterial=mul(bind.matrix,dest.inverse);
    return {...dest,source,bind,toMaterial};
  });
  if(cells.some(c=>Math.sign(det(c.toMaterial))!==Math.sign(det(cells[0].toMaterial))))throw Error('后件三角片的朝向不一致，拒绝折叠表面');
  assertUnique(cells);
  return cells;
}

export function materialPoint(cells,svgPoint) {
  const hit=cells.find(c=>inside(c.inverse,svgPoint));
  if(!hit)throw Error('此点位于后件网格之外，请选择网格覆盖的接触区');
  return at(hit.toMaterial,svgPoint);
}

// Locate a fixed source-material point, then apply that triangle's actual posed SVG coordinates.
export function posedSurfacePoint(map,point) {
  for(const indices of map.triangles){
    const from=triangle(indices.map(i=>map.source[i]));
    if(inside(from.inverse,point))return at(mul(frame(indices.map(i=>map.svg[i])),from.inverse),point);
  }
  throw Error('指定材料点不在源网格覆盖范围');
}

// Grid cells keep the same source triangle throughout replay. At a shared edge either inverse agrees.
export function materialRegions(cells,grid) {
  const {x,y,w,h,step}=grid,owners=new Int32Array(w*h).fill(-1);
  const regions=cells.map(({bind},index)=>{
    const ids=[],l=Math.max(0,Math.floor((bind.minX-x)/step)),r=Math.min(w-1,Math.floor((bind.maxX-x)/step));
    const t=Math.max(0,Math.floor((bind.minY-y)/step)),b=Math.min(h-1,Math.floor((bind.maxY-y)/step));
    for(let row=t;row<=b;row++)for(let col=l;col<=r;col++){
      const id=row*w+col;
      if(owners[id]<0&&inside(bind.inverse,[x+(col+.5)*step,y+(row+.5)*step])){owners[id]=index;ids.push(id);}
    }
    return {index,ids,left:l,top:t,width:r-l+1,height:b-t+1};
  });
  if(owners.some((owner,i)=>owner<0&&grid.inside[i]))throw Error('接触区域超出后件材料网格，请缩小圈选或扩展绑定网格');
  return regions.filter(r=>r.ids.length);
}
