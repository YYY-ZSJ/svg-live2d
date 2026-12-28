import {anchoredVertices} from './skin-fold-guard.mjs';
import {brushHits,lockedAt,paintInfluences} from './skin-weights.mjs';
import {at,invert,mul} from './geometry.mjs';
import {sourceSpaces} from './binding-anchors.mjs';

// Convert all other grids into the selected mesh's material coordinates.
// This also keeps the brush circular across differently sheared layers.
export function brushTargets(model,{id,keepPins},ids){
  const skins=model.rig.skins,source=skins.find(s=>s.id===id);
  if(!source?.mesh)throw Error('未找到当前网格 '+id);
  const target=(skin,points)=>({skin,points,pins:keepPins?anchoredVertices(skin,model.rig.sharedEdges):null});
  const result=[target(source,source.mesh.vertices)];
  if(!ids.length)return result;
  const frames=sourceSpaces(model.source.svg),toSource=invert(frames.get(source.target).local);
  for(const name of new Set(ids)){
    if(name===id)continue;
    const skin=skins.find(s=>s.id===name);
    if(!skin?.mesh)throw Error('未找到追加蒙皮 '+name);
    const matrix=mul(toSource,frames.get(skin.target).local);
    result.push(target(skin,skin.mesh.vertices.map(p=>at(matrix,p))));
  }
  return result;
}

export function brushEdit(skin,cmd,hits,pins){
  if(cmd.op==='skin.lock'){
    const vertices=hits.map(([i])=>i).filter(i=>lockedAt(skin,cmd.bone,i)!==cmd.locked);
    if(vertices.length)return {op:cmd.op,id:skin.id,bone:cmd.bone,vertices,locked:cmd.locked};
  }else{
    const value=paintInfluences(skin,cmd,hits,pins);
    if(value)return {op:'skin.set',value};
  }
}

export function brushCommands(model,cmd,ids){
  if(!ids.length&&cmd.op==='skin.brush')return cmd;
  return brushEdits(model,cmd,ids);
}

export function brushEdits(model,cmd,ids,targets=brushTargets(model,cmd,ids)){
  const commands=[];
  for(const {skin,points,pins} of targets){
    const hits=brushHits(points,cmd.path,cmd.radius,cmd.falloff,cmd);
    const edit=brushEdit(skin,cmd,hits,pins);
    if(edit)commands.push(edit);
  }
  if(!commands.length)throw Error('本笔没有改变权重或锁定状态，请检查范围和权重锁');
  return {op:'batch',commands,expectRevision:cmd.expectRevision??model.revision};
}
