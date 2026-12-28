import {at,invert,mul} from './geometry.mjs';
import {buildKeyform,withoutAxisInfluence} from './keyforms.mjs';
import {mountModeling} from './modeling-runtime.mjs';
import {releaseChanged} from './skin-refinement.mjs';

// The editor shows this correction in its own local frame. Other keyforms, constraints
// and bones remain available in the main character preview at the same parameter values.
export function localFormPreview(svg,model,item,skin,position,original,localToRoot){
  const mesh={...skin.mesh},offsets=mesh.vertices.map((_,i)=>[...(original.offsets?.[i]??[0,0])]);
  // Handles edit the key's full authored shape even when the current pose fades its influence.
  // Compiled keyforms snapshot their offsets. Send the live stroke separately
  // so each move uses current vertices once, before the key's affine transform.
  const value={...original,offsets:undefined},form={...withoutAxisInfluence(item),keys:[{at:[...position],value}]};
  const pose=Object.fromEntries(item.axes.map((a,i)=>[a.parameter,position[i]]));
  const rig={parameters:model.rig.parameters,forms:[form],skins:[{id:skin.id,target:skin.target,mesh}]};
  const apply=mountModeling(svg,{rig,source:model.source,animation:model.animation});
  const matrix=mul(localToRoot,buildKeyform(form)(pose).matrix);
  const drawable=Math.abs(matrix[0]*matrix[3]-matrix[1]*matrix[2])>=1e-9;
  const inverse=drawable?invert(matrix):null;
  const editOffsets={[skin.id]:offsets};
  const draw=()=>apply(pose,{inspectGeometry:true,editOffsets}).meshes[item.target].surfaceMap.svg;
  function valueAt(index,point){
    const local=at(inverse,point),src=mesh.vertices[index];
    return local.map((v,j)=>Math.round((v-src[j])*1000)/1000);
  }
  function move(index,point){
    offsets[index]=valueAt(index,point);
    if(skin.mesh.refinements?.length)mesh.refinements=releaseChanged(skin,skin,[[original.offsets,offsets]]).mesh.refinements;
    return draw();
  }
  function command(index,point){
    return {op:'form.key',id:item.id,at:[...position],value:{...original,offsets:offsets.map((p,i)=>i===index?valueAt(i,point):[...p])}};
  }
  return {points:draw(),drawable,move,command};
}
