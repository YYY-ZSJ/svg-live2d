import {checkSliders} from './animation-slider.mjs';
import {checkChannelMix} from './motion-channel-mix.mjs';
import {checkPendulums} from './pendulums.mjs';
import {recordedClip} from './motion-bake.mjs';
import {deformClip} from './deform-bake.mjs';
import {captureTimeline} from './capture-timeline.mjs';
import {visemeClip} from './viseme-bake.mjs';
import {pasteKeys,removeKeys} from './timeline-key-block.mjs';
import {planRange} from './timeline-range.mjs';
import {setValue,removeValue,listSplice} from './change-data.mjs';
import {checkSpring,springDefaults} from './dynamics-config.mjs';
import {checkPhysicsGroup} from './dynamics-groups.mjs';
import {performanceClip,validatePerformance} from './performance-clips.mjs';
import {planMaterial,validateMaterials} from './material-model.mjs';
import {timelineOwner} from './motion-owner.mjs';
import {planKeyShift} from './motion-key-shift.mjs';
import {planProperty,validateProperties} from './property-tracks.mjs';

import {checkLayer,entryOnTurn} from './motion-layer-check.mjs';
const validId = s=>typeof s==='string' && /^[\p{L}_][\p{L}\p{N}_.:-]*$/u.test(s) && !['constructor','prototype','__proto__'].includes(s);
const within = (n,min,max)=>Number.isFinite(n) && n>=min && n<=max;
import {curveValid,clockTime} from './value-curve.mjs';

export function keyLimits(parameter,name,duration,mix){
  return channelLimits(parameter,duration,mix?.channels[name]);
}

function channelLimits({min,max,timePrecision},duration,rule){
  const relative=['add','multiply'].includes(rule?.mode);
  return key=>{
    if(!Array.isArray(key)||key.length<2||key.length>3||!within(key[0],0,duration))throw Error('关键帧时间或顺序无效');
    if(!(relative?Number.isFinite(key[1]):within(key[1],min,max))||!curveValid(key[2]))throw Error('关键帧数值或插值无效');
    return clockTime(key[0],timePrecision);
  };
}

export function updatedKey(time,value,curve,prior){
  const t=prior?.[0]??time,c=curve??prior?.[2];
  return c===undefined?[t,value]:[t,value,c];
}

function checkTrack(params,name,keys,duration,rule) {
  if (!Object.hasOwn(params,name) || !Array.isArray(keys) || !keys.length) throw Error('参数轨道无效 '+name);
  const check=channelLimits(params[name],duration,rule);
  let last=-1;
  for(const key of keys){
    const t=check(key);
    if(t<=last)throw Error('关键帧时间或顺序无效');
    last=t;
  }
}

function checkTracks(params, tracks, duration,mix) {
  if (!tracks || typeof tracks!=='object' || Array.isArray(tracks) || !Number.isFinite(duration) || duration<=0) throw Error('片段时长或轨道无效');
  for (const [name,keys] of Object.entries(tracks)) checkTrack(params,name,keys,duration,mix?.channels[name]);
}

function checkIds(records) {
  if (!Array.isArray(records)) throw Error('动作记录必须是数组');
  const ids=new Set();
  for (const {id} of records) {
    if (!validId(id) || ids.has(id)) throw Error('动作记录 ID 无效或重复');
    ids.add(id);
  }
}

function jsonPayload(value,ancestors=new Set()) {
  if(value===null||['string','boolean'].includes(typeof value)||Number.isFinite(value))return true;
  if(!value||typeof value!=='object'||ancestors.has(value))return false;
  if(!Array.isArray(value)&&Object.getPrototypeOf(value)!==Object.prototype&&Object.getPrototypeOf(value)!==null)return false;
  if(Object.getOwnPropertySymbols(value).length)return false;
  if(Array.isArray(value)){
    const keys=Object.keys(value);
    if(keys.length!==value.length||keys.some((key,i)=>key!==String(i)))return false;
  }
  ancestors.add(value);const valid=Object.values(value).every(v=>jsonPayload(v,ancestors));ancestors.delete(value);return valid;
}

function checkEvents(owner) {
  const events=owner.events??[];checkIds(events);
  for(const item of events){
    if(!within(item.time,0,owner.duration)||typeof item.name!=='string'||!item.name.trim())throw Error('事件的时间或名称无效');
    if(Object.hasOwn(item,'payload')&&!jsonPayload(item.payload))throw Error('事件数据必须可保存为 JSON');
  }
}

export function validateMotion(model,index) {
  const {duration,tracks,loop=true,clips=[],layers=[]}=model.animation;
  const params=model.rig.parameters, springs=model.rig.physics??[];
  checkTracks(params,tracks,duration);
  if (typeof loop!=='boolean') throw Error('时间轴循环状态无效');
  const groups=model.rig.physicsGroups??[];
  for (const list of [clips,layers,springs,groups]) checkIds(list);
  for(const g of groups)checkPhysicsGroup(g,params);
  checkEvents(model.animation);
  for (const clip of clips){checkChannelMix(clip);checkTracks(params,clip.tracks,clip.duration,clip.mix);checkEvents(clip);}
  for (const layer of layers) checkLayer(layer,clips,duration);
  for (const spring of springs) checkSpring(spring,model,index,springs);
  checkSliders(model);checkPendulums(model);validatePerformance(model);
  validateMaterials(model,index);
  validateProperties(model);
}

function recordAt(model,group,cmd) {
  if (!validId(cmd.id)) throw Error('请填写稳定 ID');
  const parent=group==='physics'||group==='physicsGroups'?'rig':'animation', path=[parent,group], list=model[parent][group]??[];
  const i=list.findIndex(r=>r.id===cmd.id);
  return {path,list,i,old:list[i],save(record){
    if (i>=0) return setValue(model,[...path,i],record);
    return model[parent][group] ? listSplice(model,path,list.length,0,[record]) : setValue(model,path,[record]);
  }};
}

function fields(cmd,names) {
  const result={};
  for (const k of names.split(' ')) if (Object.hasOwn(cmd,k)) result[k]=cmd[k];
  return result;
}

function editRecord(model,index,cmd,group) {
  const r=recordAt(model,group,cmd), anim=model.animation;
  if (cmd.op.endsWith('-remove')) {
    if (!r.old) throw Error('找不到记录 '+cmd.id);
    if (group==='clips' && anim.layers?.some(l=>l.clip===cmd.id)) throw Error('先移除引用该片段的混合层');
    if (group==='physicsGroups' && model.rig.physics?.some(s=>s.group===cmd.id)) throw Error('先解除该物理组的输出绑定');
    return [listSplice(model,r.path,r.i,1,[])];
  }
  if (group==='clips') {
    const original=r.old??{id:cmd.id,label:cmd.id,duration:anim.duration,tracks:{}};
    const clip={...original,...fields(cmd,'label duration tracks events performance baked propertyTracks mix')};
    checkChannelMix(clip);checkTracks(model.rig.parameters,clip.tracks,clip.duration,clip.mix);checkEvents(clip);
    for (const layer of anim.layers??[]) if (layer.clip===clip.id) checkLayer(layer,[clip],anim.duration);
    return [r.save(clip)];
  }
  if (group==='physics') {
    const spring={id:cmd.id,...springDefaults,...r.old,...fields(cmd,'target driver group weight root tip kind gain frequency damping limit initial anchor')};
    checkSpring(spring,model,index,r.list);
    return [r.save(spring)];
  }
  if (group==='physicsGroups') {
    const g={id:cmd.id,label:cmd.id,enabled:true,strength:1,...r.old,...fields(cmd,'label inputs strength strengthParameter enabled')};
    checkPhysicsGroup(g,model.rig.parameters);return [r.save(g)];
  }
  const clip=anim.clips?.find(c=>c.id===(cmd.clip??r.old?.clip)),mix=clip?.mix;
  const layer={id:cmd.id,start:0,end:anim.duration,offset:0,rate:1,mode:'override',weight:1,
    fadeIn:mix?.fadeIn??0,fadeOut:mix?.fadeOut??0,loop:mix?.loop??false,enabled:true,
    ...r.old,...entryOnTurn(cmd.rate,clip?.duration,r.old),
    ...fields(cmd,'clip start end offset rate mode weight fadeIn fadeOut fadeCurve loop enabled eventMinWeight volume pan muted drivePendulums')};
  checkLayer(layer,anim.clips??[],anim.duration);
  if(layer.drivePendulums===true)delete layer.drivePendulums;
  return [r.save(layer)];
}

export function selectedPartner(rule,member){
  if(member===undefined)return;
  const direct=rule?.id===member,other=rule?.partner?.id===member;
  if(typeof member!=='string'||!member||direct===other)
    throw Error('member 需要此轨道唯一的外部参数 ID，请先用 find tracks 查 member');
  if(other)return rule.partner;
}

function editKey(model,cmd) {
  const {owner,path:parent}=timelineOwner(model,cmd.clip);
  if (!Object.hasOwn(model.rig.parameters,cmd.name) || !within(cmd.time,0,owner.duration)) throw Error('关键帧参数或时间无效');
  const rule=owner.mix?.channels[cmd.name],partner=selectedPartner(rule,cmd.member);
  const path=partner?[...parent,'mix','channels',cmd.name,'partner','keys']:[...parent,'tracks',cmd.name];
  const at=t=>clockTime(t,model.rig.parameters[cmd.name].timePrecision);
  const keys=[...(partner?.keys??owner.tracks[cmd.name]??[])], existing=keys.findIndex(k=>at(k[0])===at(cmd.time));
  if (cmd.op!=='motion-key' && existing<0) throw Error('所选时间没有关键帧');
  if (cmd.op==='motion-key-remove') keys.splice(existing,1);
  else if (cmd.op==='motion-key-move') {
    if (keys.some((k,j)=>j!==existing && at(k[0])===at(cmd.to))) throw Error('目标时间已有关键帧');
    keys[existing]=[cmd.to,...keys[existing].slice(1)];
  } else {
    const key=updatedKey(cmd.time,cmd.value,cmd.curve,keys[existing]);
    if (existing<0) keys.push(key); else keys[existing]=key;
  }
  if(!keys.length){
    if(rule?.partner)throw Error('联动轨至少保留一个关键帧');
    return [removeValue(model,path)];
  }
  keys.sort((a,b)=>a[0]-b[0]);checkTrack(model.rig.parameters,cmd.name,keys,owner.duration,partner??rule);
  return [setValue(model,path,keys)];
}

function editEvent(model,cmd) {
  const {owner,path}=timelineOwner(model,cmd.clip),events=[...(owner.events??[])],i=events.findIndex(k=>k.id===cmd.id);
  if(cmd.op==='motion-event-remove'){
    if(i<0)throw Error('所选事件不存在');events.splice(i,1);
  }else{
    const event={id:cmd.id,name:cmd.id,...events[i],...fields(cmd,'time name payload')};
    if(i<0)events.push(event);else events[i]=event;
    checkEvents({...owner,events});events.sort((a,b)=>a.time-b.time);
  }
  return [setValue(model,[...path,'events'],events)];
}

function motionSettings(model,cmd){
  if(cmd.reset!==undefined&&typeof cmd.reset!=='boolean')throw Error('reset 需要布尔值');
  const patch=fields(cmd,'duration loop');
  if((!cmd.reset&&!Object.keys(patch).length)||('loop' in patch&&typeof patch.loop!=='boolean'))
    throw Error('请设置时间轴时长或循环');
  const anim={...model.animation,...patch};
  const changes=[];
  if(cmd.reset){
    // Keep reusable clips and all rig data. Save only the master channels in history.
    anim.tracks={};
    changes.push(setValue(model,['animation','tracks'],anim.tracks));
    for(const key of ['propertyTracks','materials','events','layers']){
      if(!Object.hasOwn(anim,key))continue;
      changes.push(removeValue(model,['animation',key]));
      delete anim[key];
    }
  }
  checkTracks(model.rig.parameters,anim.tracks,anim.duration);
  checkEvents(anim);
  for(const layer of anim.layers??[])checkLayer(layer,anim.clips??[],anim.duration);
  for(const [key,value] of Object.entries(patch))changes.push(setValue(model,['animation',key],value));
  return changes;
}

export function planMotion(model,index,cmd) {
  switch (cmd.op) {
    case 'property-set': case 'property-key': case 'property-remove': return planProperty(model,cmd);
    case 'material-set': case 'material-key': case 'material-remove': return planMaterial(model,index,cmd);
    case 'motion-bake': {
      if(cmd.deforms!==undefined&&cmd.deforms!==false)return editRecord(model,index,deformClip(model,cmd),'clips');
      const frames=cmd.frames??captureTimeline(model,cmd);
      return editRecord(model,index,recordedClip(model,{...cmd,frames}),'clips');
    }
    case 'viseme-bake': return editRecord(model,index,visemeClip(model,cmd),'clips');
    case 'expression-set': case 'lip-sync': case 'audio-clip': return editRecord(model,index,performanceClip(model,cmd),'clips');
    case 'motion-key': case 'motion-key-move': case 'motion-key-remove': return editKey(model,cmd);
    case 'motion-range': return planRange(model,cmd);
    case 'motion-keys-remove': return removeKeys(model,cmd);
    case 'motion-keys-paste': return pasteKeys(model,cmd);
    case 'motion-keys-shift': return planKeyShift(model,cmd);
    case 'motion-event': case 'motion-event-remove': return editEvent(model,cmd);
    case 'motion-clip': case 'motion-clip-remove': return editRecord(model,index,cmd,'clips');
    case 'motion-layer': case 'motion-layer-remove': return editRecord(model,index,cmd,'layers');
    case 'physics-set': case 'physics-remove': return editRecord(model,index,cmd,'physics');
    case 'physics-group': case 'physics-group-remove': return editRecord(model,index,cmd,'physicsGroups');
    case 'motion-layer-move': {
      const r=recordAt(model,'layers',cmd);
      if (r.i<0 || !Number.isInteger(cmd.to) || !within(cmd.to,0,r.list.length-1)) throw Error('混合层位置无效');
      const layers=[...r.list];layers.splice(r.i,1);layers.splice(cmd.to,0,r.old);
      return [setValue(model,r.path,layers)];
    }
    case 'motion-settings':return motionSettings(model,cmd);
    default:return null;
  }
}
