import {digestText} from './resource-digest.mjs';
import {trackSegment} from './value-curve.mjs';
import {checkInfluences,mixInfluences} from './skin-influences.mjs';

// Linked keys use the source material's coordinates and topology, but a distinct track ID.
export function deformSkins(rig){
  const skins=rig.skins??[],links=rig.meshLinks?.filter(link=>link.ownDeform);
  if(!links?.length)return skins;
  return [...skins,...links.map(link=>({...skins.find(s=>s.id===link.source),id:link.id}))];
}

export function deformationTarget(kind,target){
  if(kind==='path'&&target?.type==='path')return {target:target.id,mesh:target.guide,vertexWeights:target.guide?.weights};
  if(kind==='bounds'&&target?.kind==='bounds')return {target:target.id,mesh:{vertices:target.points},vertexWeights:target.weights};
  return kind==='deform'?target:null;
}

export function topologyId(skin){
  if(!skin?.mesh)throw Error('变形帧需要已绑定的网格');
  const {vertices,triangles,refinements}=skin.mesh;
  return digestText(JSON.stringify([skin.target,vertices,triangles,refinements]));
}
export function validateOffsets(skin,offsets,bones){
  if(!Array.isArray(offsets)||offsets.length!==skin.mesh.vertices.length||
    offsets.some(p=>!Array.isArray(p)||p.length<2||p.length>3||!Number.isFinite(p[0])||!Number.isFinite(p[1])))
    throw Error('变形帧需要每个源网格顶点的局部 [dx, dy]');
  for(const p of offsets)if(p.length===3)checkInfluences(p[2],bones);
}
export function mixOffsets(prior,keys,time,weight,mode){
  const [i,j,u]=trackSegment(keys,time,'linear'),first=keys[i][1],last=keys[j][1];
  return first.map((v,n)=>{
    const lastValue=last[n],base=prior?.[n];
    const value=[0,1].map(k=>{
      const a=base?.[k]??0,delta=v[k]+u*(lastValue[k]-v[k]);
      return a+weight*(mode==='add'?delta:delta-a);
    });
    if(v[2]||lastValue[2]||base?.[2]){
      const extra=mixInfluences(v[2],lastValue[2],u);
      value.push(mixInfluences(base?.[2],extra,weight,mode==='add'));
    }
    return value;
  });
}
