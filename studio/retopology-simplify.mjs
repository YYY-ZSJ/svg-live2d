import {originalFaces} from './refinement-faces.mjs';
import {insertStation,retainedStations} from './retopology-seams.mjs';

function children(mesh,faces,i){
  return mesh.triangles.slice(faces[i].i,faces[i+1]?.i);
}

// Do not change the diagonals around a hand-edited vertex. Retain its original
// paint patch, including the boundary nodes shared with any recovered face.
function keepPatches(mesh,faces,extra,keep){
  const patches=new Map(),pick=new Set(extra);
  if(!pick.size)return patches;
  for(let i=0;i<faces.length;i++){
    const tris=children(mesh,faces,i);
    if(!tris.some(t=>t.some(v=>pick.has(v))))continue;
    patches.set(i,tris);
    for(const t of tris)for(const v of t)keep.add(v);
  }
  return patches;
}

// Reuse the paint compiler's proof of intact original faces and draw order.
// An edge lock, glue point or pin also needs its entire interpolation chain.
export function simplifyMesh(skin,seams=[],extra=[]){
  const {mesh}=skin,rules=mesh.refinements;
  if(!rules?.length)throw Error(skin.id+' 没有可收回的从属细分点');
  if(!Array.isArray(extra)||extra.some(i=>!Number.isSafeInteger(i)||!mesh.vertices[i])||new Set(extra).size!==extra.length)
    throw Object.assign(Error('请指定网格上存在且不重复的保留顶点'),{at:'mesh.keep'});
  const faces=originalFaces(mesh);
  if(!faces)throw Error(skin.id+' 已独立改点或改变了分面，无法完整还原原始三角面和绘序');
  const keep=retainedStations(skin,seams),patches=keepPatches(mesh,faces,extra,keep);
  for(const {vertex,from} of rules.toReversed()){
    if(keep.has(vertex))for(const i of from)keep.add(i);
  }
  if(rules.every(r=>keep.has(r.vertex)))throw Error(skin.id+' 的细分点都需要保留，请检查锁、固定点、接缝及 keep');

  const dependent=new Set(rules.map(r=>r.vertex)),index=new Map(),vertices=[];
  for(const [i,p] of mesh.vertices.entries()){
    if(!dependent.has(i))index.set(i,vertices.push([...p])-1);
  }
  const remap=t=>t.map(i=>index.get(i));
  const result={vertices,triangles:faces.map(({t})=>remap(t))};
  for(const {vertex,from,weights} of rules){
    if(!keep.has(vertex))continue;
    const n=vertices.length;
    if(insertStation(result,[...mesh.vertices[vertex]],false)!==n)
      throw Error(skin.id+' 的保护点 '+vertex+' 与其他材料点重合');
    index.set(vertex,n);
    (result.refinements??=[]).push({vertex:n,from:remap(from),weights:[...weights]});
  }
  if(patches.size&&result.refinements){
    const merged=originalFaces(result);
    if(merged?.length!==faces.length)throw Error(skin.id+' 无法保持局部修形的绘序');
    result.triangles=faces.flatMap((_,i)=>patches.get(i)?.map(remap)??children(result,merged,i));
  }
  return result;
}
