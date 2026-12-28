import {insertStation,synchronizeSeams} from './retopology-seams.mjs';
import {sameMaterialPoint} from './material-transfer.mjs';

// Keep source IDs until both edge lists refer to actual target vertices.
// Never replace a missing station by the nearest point on a different rim.
function pairedMeshes(tpl,links){
  const meshes=new Map(),originals=new Map();
  for(const rule of tpl.sharedEdges)for(const side of ['source','target']){
    const id=rule[side],link=links.get(id);
    if(!tpl.selectedSkins.includes(id)||!link?.material)
      throw Error(rule.id+' 需要两侧可编辑网格，未匹配 '+id);
    if(!meshes.has(id)){
      meshes.set(id,structuredClone(link.mesh));
      originals.set(id,link.original);
    }
    const mesh=meshes.get(id);
    for(const i of rule[side+'Edge']){
      const point=link.original.vertices[i];
      const picked=insertStation(mesh,[...point],true);
      if(mesh.vertices.some((v,j)=>j!==picked&&sameMaterialPoint(v,point)))
        throw Error(rule.id+' 的 '+id+' 截点 '+i+' 有多个对应顶点');
    }
  }
  return synchronizeSeams(tpl.sharedEdges,meshes,originals);
}

export function alignTemplateSeams(tpl,skins,rig,{maxDistance=0}){
  try{
    const {meshes,rules}=pairedMeshes(tpl,skins);
    const links=new Map(skins),updated=new Map(),commands=[];
    let added=0;
    for(const [id,mesh] of meshes){
      const link=skins.get(id),count=mesh.vertices.length-link.mesh.vertices.length;
      if(!count)continue;
      added+=count;
      const source=tpl.skins.find(s=>s.id===id);
      const material=link.space.material(source.mesh,mesh,maxDistance);
      links.set(id,{...link,mesh,material});
      updated.set(link.id,mesh);
      commands.push({op:'skin.retopology',id:link.id,mesh,maxError:0});
    }
    // Only edge validation uses this view. The commands migrate all fields,
    // including locks and animation, atomically on the real project.
    const view=rig.skins.map(s=>updated.has(s.id)?{...s,mesh:updated.get(s.id)}:s);
    const summary={added,meshes:commands.length,pairs:rules.reduce((n,r)=>n+r.sourceEdge.length,0)};
    return {rules,links,commands,rig:{...rig,skins:view},summary};
  }catch(error){
    throw Object.assign(error,{at:'transfer.alignSeams',
      hint:'检查两侧旧截点是否仍在新稿的对应外边上，必要时修正 bounds 或先恢复外形'});
  }
}
