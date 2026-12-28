import {at,invert} from './geometry.mjs';
import {signedArea} from './keyforms.mjs';
import {normalizedWeights,vertexWeights} from './skin-weights.mjs';
import {facesFor} from './skin-topology.mjs';

const tolerance=1e-8;
function uv(v){
  if(!Number.isFinite(v)||v < -tolerance||v > 1+tolerance)throw Error('Spine 网格顶点超出分件贴图范围');
  return Math.max(0,Math.min(1,v));
}

// Spine stores the perimeter first, clockwise in the image's top-left coordinate system.
export function spineTopology(mesh,points){
  const faces=mesh.triangles.map(([a,b,c])=>{
    const area=signedArea([points[a],points[b],points[c]]);
    if(Math.abs(area)<=tolerance)throw Error('Spine 网格包含退化三角形');
    return area<0?[a,b,c]:[a,c,b];
  });
  const edges=facesFor(faces),next=new Map();
  for(const owners of edges.values()){
    const [{a,b},other]=owners;
    if(owners.length>2||(other?other.b!==a:next.has(a)))throw Error('Spine 网格边界重叠');
    if(!other)next.set(a,b);
  }
  const first=next.keys().next().value,seen=new Set();
  for(let i=first;next.has(i)&&!seen.has(i);i=next.get(i))seen.add(i);
  const order=[...seen],hull=order.length;
  if(hull<3||next.get(order.at(-1))!==first||hull!==next.size||points.length-edges.size+faces.length!==1)
    throw Error('Spine 网格需要单一闭合外轮廓');
  points.forEach((_,i)=>{if(!seen.has(i))order.push(i);});
  const index=new Map(order.map((old,i)=>[old,i]));
  return {order,hull,triangles:faces.flat().map(i=>index.get(i))};
}

function influences(skin,i,point,bones,slotBone){
  const weights=vertexWeights(skin,i);
  const row=weights?Object.entries(normalizedWeights(weights)).map(([id,w])=>[bones.get(id),w]):[[slotBone,1]];
  if(!row.length)throw Error('Spine 网格顶点没有有效权重');
  return row.map(([bone,weight])=>{
    if(!bone||!Number.isFinite(weight))throw Error('Spine 网格绑定骨骼或权重无效');
    return {index:bone.index,local:at(invert(bone.matrix),point),weight};
  });
}

export function createSpineMesh({skin,region,points,bones,slotBone}){
  if(!skin.mesh||points.length!==skin.mesh.vertices.length)throw Error('Spine 网格顶点数不一致');
  const {order,hull,triangles}=spineTopology(skin.mesh,points);
  const {name,width,height,left,top}=region;
  const vertices=[],uvs=[],weighted=!!(skin.vertexWeights||skin.weights);
  const rows=order.map(i=>{
    const [x,y]=points[i],row=influences(skin,i,points[i],bones,slotBone);
    uvs.push(uv((x-left)/width),uv((top-y)/height));
    if(weighted){
      vertices.push(row.length);
      for(const bone of row)vertices.push(bone.index,...bone.local,bone.weight);
    }else vertices.push(...row[0].local);
    return row;
  });
  const attachment={type:'mesh',path:name,width,height,uvs,triangles,vertices,hull},deform=[];

  function addKey(time,posed,world){
    if(posed?.length!==rows.length)throw Error('Spine 变形帧缺少网格顶点');
    const offsets=[],inverses=new Map();
    for(const [i,row] of rows.entries()){
      let [dx,dy]=posed[order[i]];
      for(const {index,local,weight} of row){
        const matrix=world.get(index);
        if(!matrix)throw Error('Spine 变形帧缺少骨骼矩阵 '+index);
        if(!inverses.has(index))inverses.set(index,invert(matrix));
        const [x,y]=at(matrix,local);
        dx-=weight*x;dy-=weight*y;
      }
      // The same world-space residual is shared by each influence, then weighted once by Spine.
      for(const {index} of row){
        const [a,b,c,d]=inverses.get(index);
        offsets.push(a*dx+c*dy,b*dx+d*dy);
      }
    }
    if(!offsets.every(Number.isFinite))throw Error('Spine 变形偏移不是有限值');
    const vertices=offsets.map(v=>Math.abs(v)<tolerance?0:v);
    deform.push(vertices.some(Boolean)?{time,vertices}:{time});
  }
  return {attachment,order,deform,addKey};
}
