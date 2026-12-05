const has=(record,key)=>Object.hasOwn(record,key);

export function checkOutfits(rig){
  const slots=new Map((rig.slots??[]).map(s=>[s.id,s])),outfits=new Set((rig.outfits??[]).map(o=>o.id));
  for(const o of rig.outfits??[]){
    if(!o.choices||typeof o.choices!=='object'||Array.isArray(o.choices)||!Object.keys(o.choices).length)throw Error('套装需要至少一个插槽替换 '+o.id);
    for(const [id,rule] of Object.entries(o.choices)){
      const slot=slots.get(id);if(!slot)throw Error('套装引用的插槽不存在 '+id);
      const known=choice=>typeof choice==='string'&&has(slot.choices,choice);
      if(typeof rule==='string'){
        if(!known(rule))throw Error('套装引用的附件选项不存在 '+id+' / '+rule);
      }else if(!rule||typeof rule!=='object'||Array.isArray(rule)||!Object.keys(rule).length||Object.entries(rule).some(([a,b])=>!known(a)||!known(b)))
        throw Error('套装映射的原附件或新附件不存在 '+id);
    }
  }
  const stack=rig.outfitStack??[];
  if(!Array.isArray(stack)||new Set(stack).size!==stack.length||stack.some(id=>!outfits.has(id)))throw Error('穿戴顺序包含缺失或重复的套装');
}

// Animated slot keys choose their original attachment before ordered outfit substitutions.
export function bindSlots(rig){
  const byId=new Map((rig.outfits??[]).map(o=>[o.id,o])),stack=rig.outfitStack??[];
  const plan=(rig.slots??[]).map(slot=>({slot,targets:Object.entries(slot.choices),
    substitutions:stack.map(id=>byId.get(id)).filter(o=>has(o.choices,slot.id)).map(o=>[o.id,o.choices[slot.id]])}));
  return (pose,propertyChoices)=>{
    const active=new Map(),details=new Map(),visible=new Map();
    for(const {slot,targets,substitutions} of plan){
      const value=pose[slot.parameter],base=propertyChoices&&has(propertyChoices,slot.id)?propertyChoices[slot.id]:slot.stops?.filter(s=>value>=s.at).at(-1)?.choice??slot.active;
      let choice=base,last=null;
      for(const [id,rule] of substitutions){
        if(choice===null)break;
        if(typeof rule==='string'){choice=rule;last=id;}
        else if(has(rule,choice)){choice=rule[choice];last=id;}
      }
      active.set(slot.id,choice);details.set(slot.id,{base,choice,outfit:last});
      for(const [key,target] of targets)visible.set(target,key===choice);
    }
    return {visible,slots:Object.fromEntries(active),slotDetails:Object.fromEntries(details),outfitStack:[...stack]};
  };
}
