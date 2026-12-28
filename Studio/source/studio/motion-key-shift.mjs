import {setValue} from './change-data.mjs';
import {timelineOwner} from './motion-owner.mjs';

export const near=(a,b)=>Math.abs(a-b)<=8*Number.EPSILON*Math.max(1,Math.abs(a),Math.abs(b));
function bounded(v,lo,hi){
  if(!Number.isFinite(v))throw Error('平移后的关键帧超出轨道范围');
  if(near(v,lo))return lo;if(near(v,hi))return hi;
  if(v<lo||v>hi)throw Error('平移后的关键帧超出轨道范围');
  return v;
}
export function shiftKeys(keys,times,dt,dv,{duration,min,max}){
  const chosen=new Set(times);
  if(!chosen.size||chosen.size!==times.length||!Number.isFinite(dt)||!Number.isFinite(dv))throw Error('请选择不同的关键帧并输入有限的平移量');
  const moved=new Map(),result=keys.map(k=>{
    if(!chosen.has(k[0]))return k;
    const t=bounded(k[0]+dt,0,duration),v=bounded(k[1]+dv,min,max);moved.set(k[0],t);
    return [t,v,...k.slice(2)];
  }).sort((a,b)=>a[0]-b[0]);
  if(moved.size!==chosen.size)throw Error('所选关键帧已不存在');
  const ends=new Set(moved.values());
  if(result.some((k,i)=>i>0&&(ends.has(k[0])||ends.has(result[i-1][0]))&&near(k[0],result[i-1][0])))throw Error('移动后与其他关键帧相撞');
  return {keys:result,moved};
}
export function planKeyShift(model,cmd){
  const {owner,path}=timelineOwner(model,cmd.clip),groups=new Map();
  if(!Array.isArray(cmd.items)||!cmd.items.length)throw Error('请指定至少一个待移动的参数帧');
  for(const {name,time} of cmd.items){
    if(!Object.hasOwn(owner.tracks,name))throw Error('没有参数轨道 '+name);
    if(!groups.has(name))groups.set(name,[]);groups.get(name).push(time);
  }
  return [...groups].map(([name,times])=>{
    const p=model.rig.parameters[name],changed=shiftKeys(owner.tracks[name],times,cmd.dt,cmd.dv??0,{...p,duration:owner.duration});
    return setValue(model,[...path,'tracks',name],changed.keys);
  });
}
