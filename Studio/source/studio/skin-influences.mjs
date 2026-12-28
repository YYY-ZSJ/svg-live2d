import {at} from './geometry.mjs';
import {normalizedWeights,vertexWeights} from './skin-weights.mjs';

const nonzero=([x,y])=>Math.abs(x)+Math.abs(y)>1e-10;

export function residuals(ids,points,base){
  return Object.fromEntries(ids.map((id,i)=>[id,[points[i][0]-base[0],points[i][1]-base[1]]]).filter(([,v])=>nonzero(v)));
}
// For a weighted point p, each bone may have a distinct rest point p + residual[bone].
// Local corrections use the same convention. Ordinary two-component offsets stay compact.
export function checkInfluences(row,bones){
  if(!row||typeof row!=='object'||Array.isArray(row)||!bones||
     Object.entries(row).some(([id,p])=>!bones.has(id)||!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))
    throw Error('分骨偏移需要已存在的骨和有限的局部坐标');
}
export function checkBindOffsets(skin,bones){
  if(!skin.bindOffsets)return;
  if(!skin.vertexWeights&&!skin.weights)throw Error('分骨绑定坐标需要蒙皮权重');
  if(!skin.mesh||!Array.isArray(skin.bindOffsets)||skin.bindOffsets.length!==skin.mesh.vertices.length)
    throw Error('分骨绑定坐标与网格顶点数不符');
  for(const row of skin.bindOffsets)checkInfluences(row,bones);
}
export function transformInfluences(row,vector,bone){
  return Object.fromEntries(Object.entries(row).map(([id,d])=>[bone(id),vector(d)]));
}

export function mixInfluences(a,b,u,additive=false){
  if(!a&&!b)return undefined;
  const names=new Set([...Object.keys(a??{}),...Object.keys(b??{})]);
  return Object.fromEntries([...names].map(id=>{
    const [x,y]=a?.[id]??[0,0],[s,t]=b?.[id]??[0,0];
    const keep=additive?1:1-u;
    return [id,[x*keep+s*u,y*keep+t*u]];
  }));
}
export function weightedPoint(p,weights,bind,correction,matrix){
  let x=0,y=0;
  for(const [id,w] of Object.entries(normalizedWeights(weights))){
    const [a,b]=bind?.[id]??[0,0],[c,d]=correction?.[id]??[0,0];
    const q=at(matrix(id),[p[0]+a+c,p[1]+b+d]);
    x+=q[0]*w;y+=q[1]*w;
  }
  return [x,y];
}

// Average a per-bone property using that bone's share of each source vertex.
export function transferInfluences(skin,rows,map){
  const shares=rows.map((_,i)=>normalizedWeights(vertexWeights(skin,i)));
  return map.rows.map(({from,weights})=>{
    if(from.length===1)return structuredClone(rows[from[0]]??{});
    const out=new Map();
    from.forEach((i,j)=>{
      for(const [id,share] of Object.entries(shares[i])){
        const w=share*weights[j],[x,y]=rows[i]?.[id]??[0,0],v=out.get(id)??[0,0,0];
        v[0]+=x*w;v[1]+=y*w;v[2]+=w;out.set(id,v);
      }
    });
    return Object.fromEntries([...out].filter(([,v])=>v[2]>0).map(([id,[x,y,w]])=>[id,[x/w,y/w]]));
  });
}
