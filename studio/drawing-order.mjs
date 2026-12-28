import {indexTree} from './document-read.mjs';

export function validSequence(targets,ids){
  return Array.isArray(ids)&&ids.length===targets.length&&new Set(ids).size===ids.length&&ids.every(id=>targets.includes(id));
}

export function orderChoice(rule,pose,override,rest){
  const base=rule.setup?rule.targets:rest;
  let requested=override;
  if(requested===undefined){
    const value=pose[rule.parameter];
    if(rule.stops)requested=rule.stops.findLast(s=>value>=s.at)?.targets;
    else if(rule.range&&value>=rule.range[0]&&value<=rule.range[1])requested=rule.targets;
  }
  return {requested:requested??base,state:{id:rule.id,active:requested!=null}};
}

const allTargets=slots=>[...new Set(slots.flatMap(s=>Object.values(s.choices)))];

function span(slots,a){
  const start=slots.findIndex(s=>s.id===a.startSlot);
  const end=a.throughEnd?slots.length-1:slots.findIndex(s=>s.id===a.endSlot);
  if(start<0||end<0||end<start&&!a.order||a.target!=null)throw Error('请指定有效的起止插槽，或指定单个绘图目标 '+a.id);
  return slots.slice(start,end<start?undefined:end+1);
}

function orderGroup(rig,a){
  const rule=rig.orders?.find(o=>o.id===a.order);
  if(!rule)throw Error('裁剪使用的绘序不存在 '+a.order);
  const targets=new Set(rule.targets);
  const slots=(rig.slots??[]).filter(s=>Object.values(s.choices).some(t=>targets.has(t)));
  span(slots,a);
  return {rule,slots,targets};
}

// Mount all potential targets once. The current range is then selected each frame.
export function clipTargets(rig,a){
  if(a.throughEnd!=null&&typeof a.throughEnd!=='boolean')throw Error('裁剪结束方式无效 '+a.id);
  if(a.order)return allTargets(orderGroup(rig,a).slots);
  if(a.startSlot==null&&a.endSlot==null&&!a.throughEnd)return [a.target];
  return allTargets(span(rig.slots??[],a));
}

export function orderedClip(rig,a,tree){
  const {rule,slots,targets}=orderGroup(rig,a);
  const parent=tree&&indexTree(tree).get(rule.parent);
  const rest=parent?parent.slice(2).filter(Array.isArray).map(n=>n[1].id).filter(id=>targets.has(id)):allTargets(slots);
  return (choices,pose,orders)=>{
    const {requested}=orderChoice(rule,pose,orders?.[rule.id],rest);
    const first=new Map(),rank=new Map(requested.map((id,i)=>[id,i]));
    for(const s of slots){
      const picked=s.choices[choices[s.id]];
      const position=rank.get(picked)??Math.min(...Object.values(s.choices).filter(id=>targets.has(id)).map(id=>rank.get(id)));
      first.set(s,position);
    }
    return allTargets(span([...slots].sort((a,b)=>first.get(a)-first.get(b)),a));
  };
}
