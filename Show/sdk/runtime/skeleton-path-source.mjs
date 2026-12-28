import {layoutGeometry} from './vector-layout-geometry.mjs';
import {indexTree} from './document-read.mjs';
import {mul} from './geometry.mjs';
import {updatedGuide} from './skeleton-path.mjs';

// checkPathRule restricts a source path to static geometry and rigid attachments.
// In root coordinates each rigid wrapper cancels the inherited bone delta.
export function sourceGuides(model){
  const rules=model.rig.constraints?.filter(c=>c.type==='path'&&!c.guide);
  if(!rules?.length)return;
  const ids=rules.map(c=>c.path),index=indexTree(model.source.svg);
  const {entries}=layoutGeometry(model,index,{ids,includeHidden:true});
  const skins=new Map(model.rig.skins?.map(s=>[s.target,s]));
  const cache=new Map();
  for(const c of rules){
    const item=entries.get(c.path);
    if(!item?.matrix||item.error)throw Error('无法确定源导向 '+c.path+' 的局部坐标。'+(item?.error??'请核对父组及样式'));
    let bone;
    for(let p=item;p&&!bone;p=p.ancestor){
      const weights=skins.get(p.id)?.weights;
      if(weights)bone=Object.keys(weights).find(id=>weights[id]>0);
    }
    cache.set(c.id,{item,bone});
  }
  function resolve(c,deltaAtStep){
    const row=cache.get(c.id),{item,bone}=row;
    const m=bone?mul(deltaAtStep(bone),item.matrix):item.matrix;
    return updatedGuide(row,item.node[1].d,m,c.tolerance);
  }
  return {reset(){},resolve};
}
