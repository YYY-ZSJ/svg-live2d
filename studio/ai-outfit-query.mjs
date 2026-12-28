import {fields} from './ai-cues.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {outfitPreview} from './outfit-activation.mjs';

const maxIds=16,maxTimes=24;

// Keep long costume and sequence lists out of a normal keyword search.
export function wearLabel(kind,item,detail){
  const outfit=kind==='outfits';
  if(!outfit&&!(kind==='slots'&&detail))return;
  const names=Object.keys(item.choices);
  return {label:item.label,...outfit&&{exclusive:item.exclusive},
    [outfit?'slots':'choices']:names.slice(0,maxIds).join(' '),
    ...names.length>maxIds&&{more:names.length-maxIds}};
}

function activation(rig,plan,short){
  const active={},inactive={};
  const groups={bones:plan.activeBones,constraints:plan.activeConstraints,
    physics:plan.activePhysics,pendulums:plan.activePendulums};
  for(const [kind,ids] of Object.entries(groups)){
    const live=new Set(ids);
    if(ids.length>maxIds){
      const managed=new Set(rig.outfits?.flatMap(o=>o[kind]??[]));
      ids.sort((a,b)=>Number(managed.has(b))-Number(managed.has(a)));
    }
    const off=(rig[kind]??[]).map(r=>r.id).filter(id=>!live.has(id));
    if(ids.length)active[kind]=short('active.'+kind,ids);
    if(off.length)inactive[kind]=short('inactive.'+kind,off);
  }
  return {active,inactive};
}

function selection(rig,slots,short){
  const byId=new Map(rig.slots?.map(s=>[s.id,s]));
  if(slots===undefined)return short('slots',[...byId.keys()]).map(id=>byId.get(id));
  if(!Array.isArray(slots)||slots.length>maxIds||new Set(slots).size!==slots.length)
    throw Error('slots 需要至多 '+maxIds+' 个不重复的槽位 ID');
  return slots.map(id=>{
    if(typeof id!=='string')throw Error('slots 需要槽位 ID');
    if(!byId.has(id))throw Error('找不到槽位 '+id+'，请先 find {kind:"slots"}');
    return byId.get(id);
  });
}

export function findWear(model,request){
  const {wear,slots,times=[0]}=fields(request,['wear','slots','times'],'find');
  if(wear!==true&&(!Array.isArray(wear)||wear.some(id=>typeof id!=='string'||!id.trim())))
    throw Error('wear 用 true 查当前套装，或给出试穿 ID 数组，空数组卸下全部套装');
  if(!Array.isArray(times)||!times.length||times.length>maxTimes||times.some(t=>!Number.isFinite(t)||t<0||t>model.animation.duration))
    throw Error('times 需要 1 到 '+maxTimes+' 个主轴内的秒数');
  const plan=outfitPreview(model.rig,wear===true?undefined:wear);
  const omitted={};
  function short(key,ids){
    if(ids.length>maxIds)omitted[key]=ids.length-maxIds;
    return ids.slice(0,maxIds);
  }
  const selected=selection(model.rig,slots,short),names=new Set(selected.map(s=>s.id));
  const result={revision:model.revision,requested:short('requested',plan.requested),stack:short('stack',plan.stack),
    ...plan.required.length&&{required:short('required',plan.required)},...activation(model.rig,plan,short)};
  if(selected.length){
    const overlaps=Object.entries(plan.overlappingSlots).filter(([id])=>names.has(id));
    if(overlaps.length)result.overlappingSlots=Object.fromEntries(overlaps.map(([id,ids])=>[id,short('overlap.'+id,ids)]));
    const preview={...model,rig:{...model.rig,outfitStack:plan.requested}};
    const frames=evaluateFrames(preview,times.map(time=>({time})),{slots:names,slotDetails:true});
    result.cols=['time','slot','base','choice','outfit','target'];
    result.rows=[];
    for(const {time,slotDetails} of frames)for(const {id,choices} of selected){
      const {base,choice,outfit}=slotDetails[id];
      result.rows.push([time,id,base,choice,outfit,choice===null?null:choices[choice]]);
    }
  }
  if(Object.keys(omitted).length)result.omitted=omitted;
  return result;
}
