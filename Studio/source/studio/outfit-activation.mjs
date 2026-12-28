const fields=['bones','constraints','physics','pendulums'];

// Keep explicit wear requests separate from dependencies. Removing the last
// owner drops its prerequisites, unless the user also equipped them directly.
export function outfitStack(rig,requested=rig.outfitStack??[]){
  if(!Array.isArray(requested)||new Set(requested).size!==requested.length)throw Error('穿戴顺序包含缺失或重复的套装');
  const byId=new Map((rig.outfits??[]).map(o=>[o.id,o])),active=new Set(),path=[],groups=new Map();
  function add(id){
    if(active.has(id))return;
    const outfit=byId.get(id);
    if(!outfit)throw Error('找不到依赖或穿戴的套装 '+[...path,id].join(' → '));
    if(path.includes(id))throw Error('套装依赖循环 '+[...path,id].join(' → '));
    path.push(id);
    for(const base of outfit.requires??[])add(base);
    path.pop();
    const key=outfit.exclusive;
    if(key){
      if(groups.has(key))throw Error('互斥套装 '+key+' · '+groups.get(key)+' / '+id);
      groups.set(key,id);
    }
    active.add(id);
  }
  for(const id of requested)add(id);
  return [...active];
}

export function checkActivation(rig,outfit){
  for(const field of [...fields,'requires']){
    const ids=outfit[field]??[],items=field==='requires'?rig.outfits:rig[field];
    if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>!items?.some(b=>b.id===id)))
      throw Error('套装 '+outfit.id+' 中的 '+field+' 引用重复或不存在');
  }
  if(outfit.matchBase!=null&&typeof outfit.matchBase!=='boolean')throw Error('套装的基础选项匹配开关无效 '+outfit.id);
  if(outfit.exclusive!=null&&(typeof outfit.exclusive!=='string'||!outfit.exclusive.trim()))throw Error('套装互斥组名无效 '+outfit.id);
  if(!Object.keys(outfit.choices).length&&!outfit.requires?.length&&!fields.some(k=>outfit[k]?.length))
    throw Error('套装需要插槽替换、激活项或依赖 '+outfit.id);
}

// A substitution may select a skin managed by a different outfit. Keep its
// weighted bones live, even if the original owner is absent.
export function slotRules(slot,worn){
  return worn.filter(o=>Object.hasOwn(o.choices,slot.id)).map(o=>[o.id,o.choices[slot.id],o.matchBase]);
}

export function slotSelection(base,rules){
  let choice=base,outfit=null;
  if(base!==null)for(const [id,rule,matchBase] of rules){
    const key=matchBase?base:choice;
    if(rule===null||typeof rule==='string'){choice=rule;outfit=id;}
    else if(key!==null&&Object.hasOwn(rule,key)){choice=rule[key];outfit=id;}
  }
  return {base,choice,outfit};
}

function includeReplacementBones(rig,worn,include){
  const targets=new Set(),linkedSkins=new Set();
  for(const slot of rig.slots??[]){
    const rules=slotRules(slot,worn);
    if(!rules.length)continue;
    for(const key of Object.keys(slot.choices)){
      const {choice,outfit}=slotSelection(key,rules);
      if(outfit!==null&&choice!==null)targets.add(slot.choices[choice]);
    }
  }
  for(const link of rig.meshLinks??[])
    if(targets.has(link.target)&&(link.sourceKind??'skin')==='skin')linkedSkins.add(link.source);
  for(const skin of rig.skins??[]){
    if(!targets.has(skin.target)&&!linkedSkins.has(skin.id))continue;
    for(const row of [skin.weights,...skin.vertexWeights??[]])
      for(const [id,w] of Object.entries(row??{}))if(w>0)include(id);
  }
}

export function outfitActivation(rig){
  const outfits=rig.outfits??[],worn=outfitStack(rig).map(id=>outfits.find(o=>o.id===id));
  const enabled={};
  for(const field of fields){
    const managed=new Set(outfits.flatMap(o=>o[field]??[]));
    enabled[field]=new Set([...(rig[field]??[]).filter(r=>!managed.has(r.id)).map(r=>r.id),...worn.flatMap(o=>o[field]??[])]);
  }
  const all=new Map((rig.bones??[]).map(b=>[b.id,b]));
  const include=id=>{
    if(all.has(id))enabled.bones.add(id);
  };
  if(worn.length&&enabled.bones.size<all.size)includeReplacementBones(rig,worn,include);
  const conditional=[];
  for(const c of rig.constraints??[]){
    if(!enabled.constraints.has(c.id))continue;
    const inputs=[...c.bones??[],c.bone,c.from,c.targetBone,c.angleBone];
    for(const row of c.guide?.weights??[])inputs.push(...Object.keys(row));
    if(c.requireActiveBones)conditional.push([c.id,inputs]);
    else for(const id of inputs)include(id);
  }
  for(const id of enabled.bones)include(all.get(id)?.parent);
  for(const [id,inputs] of conditional)
    if(inputs.some(b=>b!=null&&!enabled.bones.has(b)))enabled.constraints.delete(id);
  return enabled;
}

export function outfitPreview(rig,requested=rig.outfitStack??[]){
  const stack=outfitStack(rig,requested),owners=new Map(),slots=new Map();
  for(const id of stack){
    const item=rig.outfits.find(o=>o.id===id);
    for(const bone of item.bones??[])owners.set(bone,[...owners.get(bone)??[],id]);
    for(const slot of Object.keys(item.choices))slots.set(slot,[...slots.get(slot)??[],id]);
  }
  const multiple=entries=>Object.fromEntries([...entries].filter(([,ids])=>ids.length>1));
  const active=outfitActivation({...rig,outfitStack:requested});
  return {stack,requested:[...requested],required:stack.filter(id=>!requested.includes(id)),sharedBones:multiple(owners),
    overlappingSlots:multiple(slots),activeBones:[...active.bones],activeConstraints:[...active.constraints],
    activePhysics:[...active.physics],activePendulums:[...active.pendulums]};
}
