export const neutralTint=Object.freeze({lightR:1,lightG:1,lightB:1,darkR:0,darkG:0,darkB:0,alpha:1});
export const tintChannels=Object.keys(neutralTint);
export function tintNumber(value){
  return Number.isFinite(value)&&value>=0&&value<=1;
}
export function checkTint(slot){
  const t=slot.tint;
  if(t!==undefined&&(!t||typeof t!=='object'||Array.isArray(t)||Object.entries(t).some(([k,v])=>!Object.hasOwn(neutralTint,k)||!tintNumber(v))))
    throw Error('插槽双色分量需要 0 到 1 之间的数值 '+slot.id);
}

export function tintTargets(model){
  const ids=new Set();
  for(const owner of [model.animation,...model.animation.clips??[]])
    for(const r of owner.propertyTracks??[])if(r.kind==='tint')ids.add(r.target);
  const targets=new Set();
  for(const slot of model.rig.slots??[])if(slot.tint||ids.has(slot.id))
    for(const target of Object.values(slot.choices))targets.add(target);
  return targets;
}

// Map black to the dark endpoint and white to the light endpoint in sRGB.
export function tintCoefficients(tint){
  const {lightR,lightG,lightB,darkR,darkG,darkB,alpha}={...neutralTint,...tint};
  return [lightR-darkR,lightG-darkG,lightB-darkB,darkR,darkG,darkB,alpha];
}

export function mixTint(result,slot,channel,value,weight,mode){
  const rest=slot.tint?.[channel]??neutralTint[channel];
  const tints=result.tints??=Object.create(null),current=tints[slot.id]??=Object.create(null);
  const prior=current[channel]??rest;
  const next=mode==='add'?prior+weight*(value-rest):weight===1?value:prior+weight*(value-prior);
  current[channel]=Math.max(0,Math.min(1,next));
}

export function tintKeys(model,target,clip,time,values){
  const owner=clip?model.animation.clips?.find(c=>c.id===clip):model.animation;
  if(!owner)throw Error('请先选择有效的片段');
  const records=owner.propertyTracks??[];
  const commands=Object.entries(values).map(([channel,value])=>{
    const row=records.find(r=>r.kind==='tint'&&r.target===target&&r.channel===channel);
    if(row)return {op:'property-key',clip,id:row.id,time,value,curve:row.keys.find(k=>k[0]===time)?.[2]};
    let id=target+'-'+channel;
    while(records.some(r=>r.id===id))id+='-';
    return {op:'property-set',clip,id,value:{kind:'tint',target,channel,keys:[[time,value]]}};
  });
  return {op:'batch',commands,expectRevision:model.revision};
}
