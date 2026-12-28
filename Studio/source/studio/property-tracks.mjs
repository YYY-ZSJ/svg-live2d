import {validSequence} from './drawing-order.mjs';
import {projectionRest} from './bone-projection.mjs';
import {tintNumber,tintChannels} from './slot-tint.mjs';
import {setValue,listSplice} from './change-data.mjs';
import {channelsFor,constraintChannels,heldConstraint,ikSwitches,limitConstraint} from './animated-constraints.mjs';
import {deformationTarget,topologyId,validateOffsets} from './deform-track.mjs';
import {authoredKey,curveValid,clockTime} from './value-curve.mjs';
import {timelineOwner} from './motion-owner.mjs';
import {validateFinal} from './final-pose.mjs';
import {scale,rest,lookup} from './property-sampler.mjs';
export {collections,targetsFor,keyedBoneLocal,propertiesAt,propertySampler} from './property-sampler.mjs';
import {boneChannels,checkAffineChannels} from './skeleton-transform.mjs';

export const propertyChannels={projection:Object.keys(projectionRest),final:['world','local'],spring:['offset'],path:['offsets'],bounds:['offsets'],constraint:constraintChannels,deform:['offsets'],bone:[...boneChannels,'scale'],slot:['attachment'],tint:tintChannels,order:['sequence']};
const identity=r=>JSON.stringify([r.kind,r.target,r.channel]);

function validateRecord(m,r,duration) {
  if(!r||typeof r.id!=='string'||!r.id.trim()||!Object.hasOwn(propertyChannels,r.kind)||!propertyChannels[r.kind].includes(r.channel))throw Error('属性轨道种类或通道无效');
  const target=lookup(m,r);
  if(!target||!Array.isArray(r.keys)||!r.keys.length)throw Error('属性轨道需要已存在的目标和关键帧');
  const surface=deformationTarget(r.kind,target);
  const bones=r.kind==='deform'||surface?.vertexWeights?new Set((m.rig.bones??[]).map(b=>b.id)):null;
  if(r.channel==='offsets'&&r.topology!==topologyId(surface))throw Error('网格拓扑已改变，请先迁移或移除变形轨 '+r.id);
  if(r.kind==='constraint'&&!channelsFor(target).includes(r.channel))throw Error('约束类型不支持该属性');
  if(r.timePrecision!==undefined&&r.timePrecision!=='float32')throw Error('属性帧时间精度无效');
  let previous=-Infinity;
  function validateKey(k){
    if(!Array.isArray(k)||k.length<2||k.length>3||!Number.isFinite(k[0])||k[0]<=previous||k[0]<0||k[0]>duration)throw Error('属性帧时间超界或没有严格递增');
    if(r.timePrecision&&clockTime(k[0],r.timePrecision)<=clockTime(previous,r.timePrecision))throw Error('同一单精度时刻不能重复记录属性帧');
    const [,v,ease]=k;previous=k[0];
    if(!curveValid(ease))throw Error('属性帧插值无效');
    const held=ease===undefined||ease==='step'||ease==='inverseStep';
    if(r.kind==='final')validateFinal(v,r.channel,r.keys[0][1],target);
    else if(r.kind==='projection'){
      if(!Number.isFinite(v))throw Error('翻面投影帧需要有限数值');
    }else if(r.kind==='tint'){
      if(!tintNumber(v))throw Error('插槽明暗色和透明度的范围是 0 到 1');
    }else if(r.kind==='spring'){
      if(!Number.isFinite(v))throw Error('惯性偏移帧需要有限数值');
    }else if(r.kind==='constraint'){
      if(!Number.isFinite(v)||limitConstraint(r.channel,v)!==v||
        heldConstraint(r.channel)&&!held||ikSwitches.includes(r.channel)&&![0,1].includes(v)||
        r.channel==='bend'&&![-1,1].includes(v)||r.channel==='reset'&&!Number.isInteger(v))throw Error('约束键数值或方向无效');
    }else if(surface)validateOffsets(surface,v,bones);
    else if(r.kind==='bone'){
      if(!Number.isFinite(v))throw Error('骨骼数值帧或插值无效');
      if(scale(r.channel)&&v*rest(target,r.channel)<=0||r.channel==='shear'&&Math.abs(v)>=90)throw Error('骨骼属性键越过奇异坐标系');
      if(scale(r.channel)){
        const probe={...target,drivers:{...target.drivers}},names=r.channel==='scale'?['scaleX','scaleY']:[r.channel];
        for(const name of names){
          const ratio=r.channel==='scale'?v:v/rest(target,name);
          probe[name]=rest(target,name)*ratio;
          if(probe.drivers[name])probe.drivers[name]=probe.drivers[name].map(d=>({...d,gain:d.gain*ratio}));
        }
        checkAffineChannels(probe,m.rig.parameters);
      }
    }else{
      if(!held)throw Error('附件与绘序使用保持插值');
      if(r.kind==='slot'&&v!==null&&(typeof v!=='string'||!Object.hasOwn(target.choices,v)))throw Error('附件键引用不存在的插槽选项');
      if(r.kind==='order'&&v!==null&&!validSequence(target.targets,v))throw Error('绘序键应为该规则所有对象的排列，或 null 恢复源顺序');
    }
  }
  for(const [i,key] of r.keys.entries()){
    try{validateKey(key)}catch(error){error.keyIndex=i;throw error;}
  }
}
export function validateProperties(model) {
  for(const owner of [model.animation,...model.animation.clips??[]]){
    const rows=owner.propertyTracks??[];
    if(!Array.isArray(rows))throw Error('属性轨道应为数组');
    for(const r of rows)validateRecord(model,r,owner.duration);
    if(new Set(rows.map(r=>r.id)).size!==rows.length||new Set(rows.map(identity)).size!==rows.length)throw Error('同一时间轴不可重复记录同一属性或 ID');
  }
}
export function prepareProperty(model,r,duration){
  if(r.channel==='offsets'&&r.topology===undefined)r={...r,topology:topologyId(deformationTarget(r.kind,lookup(model,r)))};
  validateRecord(model,r,duration);
  return r;
}
// A vertex chosen in the editor must respond to its own keys. Importing a
// complete vector track without a selected vertex retains interpolation.
export function vertexEdits(model,cmd){
  const {owner}=timelineOwner(model,cmd.clip);
  const row=cmd.op==='property-set'?cmd.value:owner.propertyTracks?.find(r=>r.id===cmd.id);
  if(row?.kind!=='deform'||cmd.remove)return [cmd];
  const link=model.rig.meshLinks?.find(l=>l.ownDeform&&l.id===row.target);
  const skin=model.rig.skins?.find(s=>s.id===(link?.source??row.target));
  if(!skin?.mesh?.refinements?.some(r=>r.vertex===cmd.vertex))return [cmd];
  return [{op:'skin.topology',id:skin.id,action:'release',vertex:cmd.vertex},cmd];
}
export function planProperty(model,cmd) {
  const {owner,path}=timelineOwner(model,cmd.clip),list=owner.propertyTracks??[],p=[...path,'propertyTracks'];
  const i=list.findIndex(r=>r.id===cmd.id),old=list[i];
  if(cmd.op==='property-remove'){
    if(!old)throw Error('属性轨道不存在');return [listSplice(model,p,i,1)];
  }
  let r;
  if(cmd.op==='property-key'){
    if(!old)throw Error('请先建立属性轨道');
    const time=authoredKey(old.keys,cmd.time,old.timePrecision)?.[0]??cmd.time;
    const keys=old.keys.filter(k=>k[0]!==time);
    if(cmd.remove===true){if(keys.length===old.keys.length)throw Error('该时刻没有属性帧');}
    else keys.push(cmd.curve===undefined?[time,cmd.value]:[time,cmd.value,cmd.curve]);
    r={...old,keys:keys.sort((a,b)=>a[0]-b[0])};
  }else r={...old,...cmd.value,id:cmd.id};
  r=prepareProperty(model,r,owner.duration);
  return [owner.propertyTracks?listSplice(model,p,i<0?list.length:i,i<0?0:1,[r]):setValue(model,p,[r])];
}
