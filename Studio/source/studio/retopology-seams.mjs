import {interpolate} from './skin-refinement.mjs';
import {locateMaterial,sameMaterialPoint,segmentParameter} from './material-transfer.mjs';

export function insertStation(mesh,p,dependent){
  const index=mesh.vertices.findIndex(v=>sameMaterialPoint(v,p));
  if(index>=0)return index;
  const {from,weights,miss}=locateMaterial(mesh,p);
  if(miss>1e-8||from.length<2)throw Error('新网格未覆盖锁点、固定点或接缝 '+p.join(', '));
  const vertex=mesh.vertices.push(p)-1;
  mesh.triangles=mesh.triangles.flatMap(t=>{
    if(!from.every(i=>t.includes(i)))return [t];
    if(from.length===3)return t.map((a,i)=>[a,t[(i+1)%3],vertex]);
    const i=t.findIndex(v=>!from.includes(v)),a=t[(i+1)%3],b=t[(i+2)%3];
    return [[a,vertex,t[i]],[vertex,b,t[i]]];
  });
  if(dependent)(mesh.refinements??=[]).push({vertex,from,weights});
  return vertex;
}

export function retainedStations(skin,seams){
  const required=new Set(skin.foldGuard?.pins);
  for(const lock of Object.values(skin.weightLocks??{}))if(lock!==true)for(const i of lock)required.add(i);
  for(const seam of seams)for(const side of ['source','target']){
    if(seam[side]===skin.id)for(const i of seam[side+'Edge'])required.add(i);
  }
  return required;
}

function stations(original,edge,mesh){
  const rows=[];
  for(let i=1;i<edge.length;i++){
    const a=original.vertices[edge[i-1]],b=original.vertices[edge[i]];
    const group=[];
    mesh.vertices.forEach((p,id)=>{
      const t=segmentParameter(a,b,p);
      if(t===1||sameMaterialPoint(p,b))return;
      const q=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
      if(sameMaterialPoint(q,p))group.push({id,index:i-1,t});
    });
    rows.push(...group.sort((a,b)=>a.t-b.t));
  }
  const last=original.vertices[edge.at(-1)];
  rows.push({id:mesh.vertices.findIndex(p=>sameMaterialPoint(last,p)),index:edge.length-2,t:1});
  return rows;
}

const sampleEdge=(values,{index:i,t})=>t===1?values[i+1]:values[i]+(values[i+1]-values[i])*t;
const edgePoint=(mesh,edge,{index:i,t})=>interpolate(mesh.vertices,[edge[i],edge[i+1]],[1-t,t]);

function updateSeam(seam,side,meshes,originals){
  const other=side==='source'?'target':'source',a=seam[side],b=seam[other],edge=seam[side+'Edge'];
  const row=stations(originals.get(a),edge,meshes.get(a)),otherEdge=seam[other+'Edge'];
  const next={...seam,[side+'Edge']:row.map(r=>r.id)};
  const peer=originals.get(b);
  if(row.length!==edge.length&&!meshes.has(b))meshes.set(b,structuredClone(peer));
  if(meshes.has(b)){
    next[other+'Edge']=row.map(r=>insertStation(meshes.get(b),edgePoint(peer,otherEdge,r),true));
  }
  for(const field of ['weights','sourceWeights','targetWeights','minimums']){
    if(seam[field])next[field]=row.map(r=>sampleEdge(seam[field],r));
  }
  return next;
}

export function matchSeams(rig,skin,mesh){
  const seams=rig.sharedEdges??[],originals=new Map(rig.skins.map(s=>[s.id,s.mesh]));
  const meshes=new Map([[skin.id,mesh]]);
  for(const i of retainedStations(skin,seams))insertStation(mesh,[...skin.mesh.vertices[i]],false);
  return synchronizeSeams(seams,meshes,originals);
}

// Adding a station on a seam can also affect another seam sharing that edge.
// Propagate until a full pass adds no new vertices, then assign station weights.
export function synchronizeSeams(seams,meshes,originals){
  let rules;
  const size=()=>[...meshes.values()].reduce((s,m)=>s+m.vertices.length,0);
  for(let pass=0;pass<=seams.length+1;pass++){
    const count=size();
    rules=seams.map(seam=>{
      if(meshes.has(seam.source)&&meshes.has(seam.target))updateSeam(seam,'target',meshes,originals);
      if(meshes.has(seam.source))return updateSeam(seam,'source',meshes,originals);
      if(meshes.has(seam.target))return updateSeam(seam,'target',meshes,originals);
      return seam;
    });
    if(count===size())return {meshes,rules};
  }
  throw Error('共享边的截点无法同步，请检查重复或交叉接缝');
}
