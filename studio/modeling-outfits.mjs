import {tintCoefficients} from './slot-tint.mjs';
import {checkActivation,outfitStack,slotRules,slotSelection} from './outfit-activation.mjs';
const has=(record,key)=>Object.hasOwn(record,key);

export function checkOutfits(rig){
  const slots=new Map((rig.slots??[]).map(s=>[s.id,s]));
  for(const o of rig.outfits??[]){
    if(!o.choices||typeof o.choices!=='object'||Array.isArray(o.choices))throw Error('套装替换表无效 '+o.id);
    checkActivation(rig,o);
    for(const [id,rule] of Object.entries(o.choices)){
      const slot=slots.get(id);if(!slot)throw Error('套装引用的插槽不存在 '+id);
      const known=choice=>typeof choice==='string'&&has(slot.choices,choice);
      if(rule===null)continue;
      if(typeof rule==='string'){
        if(!known(rule))throw Error('套装引用的附件选项不存在 '+id+' / '+rule);
      }else if(!rule||typeof rule!=='object'||Array.isArray(rule)||!Object.keys(rule).length||Object.entries(rule).some(([a,b])=>!known(a)||(b!==null&&!known(b))))
        throw Error('套装映射的原附件或新附件不存在 '+id);
    }
  }
  for(const o of rig.outfits??[])if(o.requires?.length)outfitStack(rig,[o.id]);
  outfitStack(rig);
}

export function sequenceChoice({frames,fps,mode='loop',reverse=false,index=0},time){
  const last=frames.length-1,step=index+Math.floor(time*fps+1e-9);
  let i=step%frames.length;
  if(mode==='pingpong'&&last)i=last-Math.abs(step%(last*2)-last);
  if(mode==='once')i=Math.min(step,last);
  return frames[reverse?last-i:i];
}

// Animated slot keys choose their original attachment before ordered outfit substitutions.
export function bindSlots(rig){
  const stack=outfitStack(rig),worn=stack.map(id=>rig.outfits.find(o=>o.id===id));
  const plan=(rig.slots??[]).map(slot=>({slot,targets:Object.entries(slot.choices),
    substitutions:slotRules(slot,worn)}));
  return (pose,propertyChoices,time,tints)=>{
    let slotTints;
    const active=new Map(),details=new Map(),visible=new Map();
    for(const {slot,targets,substitutions} of plan){
      const value=pose[slot.parameter];
      let base=slot.stops?.filter(s=>value>=s.at).at(-1)?.choice??slot.active;
      if(slot.sequence&&Number.isFinite(time))base=sequenceChoice(slot.sequence,time);
      if(propertyChoices&&has(propertyChoices,slot.id))base=propertyChoices[slot.id];
      const selection=slotSelection(base,substitutions),{choice}=selection;
      if(choice!==null&&(slot.tint||tints?.[slot.id])){
        slotTints??=Object.create(null);
        slotTints[slot.choices[choice]]=tintCoefficients({...slot.tint,...tints?.[slot.id]});
      }
      active.set(slot.id,choice);details.set(slot.id,selection);
      for(const [key,target] of targets)visible.set(target,key===choice);
    }
    return {visible,slotTints,slots:Object.fromEntries(active),slotDetails:Object.fromEntries(details),outfitStack:[...stack]};
  };
}
