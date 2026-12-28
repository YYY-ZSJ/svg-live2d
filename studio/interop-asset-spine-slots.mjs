import {visitParameterFields} from './parameter-rename.mjs';
import {bindSlots} from './modeling-outfits.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {propertySampler} from './property-sampler.mjs';
import {parameterCuts,sequenceCuts} from './interop-asset-spine-control.mjs';
import {switchKeys,switchSource} from './interop-asset-spine-switch.mjs';
import {bakeIssue} from './interop-asset-bake-plan.mjs';

const maxKeys=1024*1024;
const issue=message=>bakeIssue('slots',message,'用 ai 工程 find {"kind":"slots"} 核对槽位 ID，slots 可填 true 或槽位 ID 数组');

function selectedSlots({rig,animation},requested){
  const slots=rig.slots??[],moving=new Set(),tinted=new Set(),placed=new Set();
  for(const layer of animation.layers??[])if(layer.enabled&&layer.weight)placed.add(layer.clip);
  for(const slider of rig.sliders??[])if(slider.mix!==0)placed.add(slider.clip);
  for(const owner of [animation,...(animation.clips??[]).filter(c=>placed.has(c.id))])
    for(const r of owner.propertyTracks??[]){
      if(r.kind==='slot')moving.add(r.target);
      if(owner!==animation&&r.kind==='tint')tinted.add(r.target);
    }
  const selection=slot=>({slot,attachment:!!slot.sequence||slot.parameter!=null||moving.has(slot.id),tint:tinted.has(slot.id)});
  const eligible=item=>item.attachment||item.tint;
  if(requested===true){
    const all=slots.map(selection).filter(eligible);
    if(!all.length)throw issue('没有可合入的附件序列、换装参数、槽位键或混合色键');
    return all;
  }
  if(!Array.isArray(requested)||!requested.length||requested.some(id=>typeof id!=='string'))
    throw issue('请选择要合入的附件槽位');
  const used=new Set();
  return requested.map(id=>{
    const slot=slots.find(s=>s.id===id);
    if(!slot)throw issue('找不到槽位 '+id);
    const item=selection(slot);
    if(!eligible(item))throw issue(id+' 没有附件序列、换装参数、启用的槽位键或混合色键');
    if(used.has(id))throw issue('重复选择槽位 '+id);
    used.add(id);return item;
  });
}

function attachmentKeys(model,slot,clock,snapSteps){
  const {id,parameter}=slot,source=switchSource(model,{kind:'slot',id,parameter});
  const properties=propertySampler(source),bind=bindSlots({slots:[slot]}),nominal=new Map();
  const empty=model.interop?.['spine-4.2']?.empty?.find(e=>e.slot===id)?.choice;
  const pose=t=>parameter?sampleAuthoredMotion(source,t):{};
  function read(t){
    // Keep the pre-outfit key: the destination skin still chooses its own art.
    const {base}=bind(pose(t),properties(t).slots,t).slotDetails[id];
    return base===empty?null:base;
  }
  function extraCuts(times,add){
    if(slot.sequence)sequenceCuts(slot,source.animation.duration,add,nominal);
    if(parameter)parameterCuts(source,slot,times,add,t=>pose(t)[parameter],t=>properties(t).slots[id]!==undefined);
  }
  return switchKeys(source,{field:'slots',id,label:'槽位「'+id+'」',read,extraCuts,nominal,clock,snapSteps});
}

function slotParameters({rig,viewCorrections},slots,targets){
  const ids=new Set(slots.map(s=>s.parameter).filter(Boolean));
  // Do not claim that a slot bake also flattened another consumer's motion.
  if(ids.size){
    const other={...rig,slots:rig.slots.filter(s=>!targets.has(s.id)),parameterGroups:[]};
    visitParameterFields({rig:other,viewCorrections},id=>ids.delete(id));
  }
  return ids;
}

export function bakeSlots(model,bake,clock){
  const selected=selectedSlots(model,bake.slots),tints=selected.filter(s=>s.tint).map(s=>s.slot);
  const slots=selected.filter(s=>s.attachment).map(s=>s.slot),targets=new Set(slots.map(s=>s.id)),rows=[];
  const report={slotTargets:selected.length,slotKeys:0,slotChecks:0,slotSnapped:0,slotEarlier:0,slotMaxShift:0};
  for(const slot of slots){
    const {keys,stats}=attachmentKeys(model,slot,clock,bake.snapSteps);
    report.slotChecks+=stats.checks;
    report.slotKeys+=keys.length;
    report.slotSnapped+=stats.snapped;
    report.slotEarlier+=stats.earlier;
    if(report.slotKeys>maxKeys)throw issue('附件键累计超过 '+maxKeys+' 个，请减少槽位或拆分动作');
    if(stats.maxShift>report.slotMaxShift)Object.assign(report,{slotMaxShift:stats.maxShift,
      slotSourceTime:stats.sourceTime,slotSnappedTime:stats.snappedTime,slotWorst:slot.id});
    rows.push({id:slot.id,target:slot.id,kind:'slot',channel:'attachment',timePrecision:'float32',keys});
  }
  return {rows,targets,report,tints,parameters:slotParameters(model,slots,targets)};
}

// Imported sequence keys can be only a fraction of a frame apart. Without
// sliders, the selected slot parameters cannot affect the deformation rows.
export function deformSource(model,slots){
  if(!slots?.parameters.size||model.rig.sliders?.length)return model;
  const strip=owner=>({...owner,
    tracks:Object.fromEntries(Object.entries(owner.tracks).filter(([id])=>!slots.parameters.has(id)))});
  const animation=strip(model.animation);
  if(animation.clips)animation.clips=animation.clips.map(strip);
  return {...model,animation};
}
