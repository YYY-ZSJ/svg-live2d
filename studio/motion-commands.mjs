import {setValue,removeValue,listSplice} from './change-data.mjs';
import {checkSpring,springDefaults} from './dynamics-config.mjs';
import {checkPhysicsGroup} from './dynamics-groups.mjs';
import {performanceClip,validatePerformance} from './performance-clips.mjs';
import {planMaterial,validateMaterials} from './material-model.mjs';
import {timelineOwner} from './motion-owner.mjs';
import {planKeyShift} from './motion-key-shift.mjs';
import {planProperty,validateProperties} from './property-tracks.mjs';

const nonnegative = n=>Number.isFinite(n) && n>=0;
const validId = s=>typeof s==='string' && /^[\p{L}_][\p{L}\p{N}_.:-]*$/u.test(s) && !['constructor','prototype','__proto__'].includes(s);
const within = (n,min,max)=>Number.isFinite(n) && n>=min && n<=max;
const curveValid = c=>c===undefined || ['smooth','linear','step'].includes(c) || (Array.isArray(c) && c.length===4 && c.every(n=>within(n,0,1)));
const animationPath=['animation'];

function checkTrack(params,name,keys,duration) {
  if (!Object.hasOwn(params,name) || !Array.isArray(keys) || !keys.length) throw Error('参数轨道无效 '+name);
  const {min,max}=params[name];
  let last=-1;
  for (const key of keys) {
    if (!Array.isArray(key) || key.length<2 || key.length>3 || !within(key[0],0,duration) || key[0]<=last) throw Error('关键帧时间或顺序无效');
    if (!within(key[1],min,max) || !curveValid(key[2])) throw Error('关键帧数值或插值无效');
    last=key[0];
  }
}

function checkTracks(params, tracks, duration) {
  if (!tracks || typeof tracks!=='object' || Array.isArray(tracks) || !Number.isFinite(duration) || duration<=0) throw Error('片段时长或轨道无效');
  for (const [name,keys] of Object.entries(tracks)) checkTrack(params,name,keys,duration);
}

function checkLayer(layer, clips, duration) {
  const clip=clips.find(c=>c.id===layer.clip);
  if (!clip) throw Error('请指定已有片段');
  if (!within(layer.start,0,duration) || !within(layer.end,0,duration) || layer.start>=layer.end) throw Error('片段在时间轴上的起止无效');
  if (!within(layer.offset,0,clip.duration) || !Number.isFinite(layer.rate) || layer.rate===0) throw Error('片段入口或播放速度无效');
  if (!within(layer.weight,0,1) || !['override','add'].includes(layer.mode)) throw Error('混合权重或方式无效');
  if (layer.eventMinWeight!==undefined && !within(layer.eventMinWeight,0,1)) throw Error('事件最低权重应在 0 到 1 之间');
  if (!nonnegative(layer.fadeIn) || !nonnegative(layer.fadeOut) || layer.fadeIn+layer.fadeOut>layer.end-layer.start) throw Error('淡入淡出超出播放区间');
  if (typeof layer.loop!=='boolean' || typeof layer.enabled!=='boolean') throw Error('循环和启用状态必须是布尔值');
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
  for (const clip of clips){checkTracks(params,clip.tracks,clip.duration);checkEvents(clip);}
  for (const layer of layers) checkLayer(layer,clips,duration);
  for (const spring of springs) checkSpring(spring,model,index,springs);
  validatePerformance(model);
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
    const clip={id:cmd.id,label:cmd.id,duration:anim.duration,tracks:{},...r.old,...fields(cmd,'label duration tracks events performance')};
    checkTracks(model.rig.parameters,clip.tracks,clip.duration);checkEvents(clip);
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
  const layer={id:cmd.id,start:0,end:anim.duration,offset:0,rate:1,mode:'override',weight:1,fadeIn:0,fadeOut:0,loop:false,enabled:true,...r.old,...fields(cmd,'clip start end offset rate mode weight fadeIn fadeOut loop enabled eventMinWeight')};
  checkLayer(layer,anim.clips??[],anim.duration);
  return [r.save(layer)];
}

function editKey(model,cmd) {
  const {owner,path:parent}=timelineOwner(model,cmd.clip),path=[...parent,'tracks'];
  if (!Object.hasOwn(model.rig.parameters,cmd.name) || !within(cmd.time,0,owner.duration)) throw Error('关键帧参数或时间无效');
  const keys=[...(owner.tracks[cmd.name]??[])], existing=keys.findIndex(k=>k[0]===cmd.time);
  if (cmd.op!=='motion-key' && existing<0) throw Error('所选时间没有关键帧');
  if (cmd.op==='motion-key-remove') keys.splice(existing,1);
  else if (cmd.op==='motion-key-move') {
    if (keys.some((k,j)=>j!==existing && k[0]===cmd.to)) throw Error('目标时间已有关键帧');
    keys[existing]=[cmd.to,...keys[existing].slice(1)];
  } else {
    const curve=cmd.curve??keys[existing]?.[2];
    const key=curve===undefined?[cmd.time,cmd.value]:[cmd.time,cmd.value,curve];
    if (existing<0) keys.push(key); else keys[existing]=key;
  }
  if (!keys.length) return [removeValue(model,[...path,cmd.name])];
  keys.sort((a,b)=>a[0]-b[0]);checkTrack(model.rig.parameters,cmd.name,keys,owner.duration);
  return [setValue(model,[...path,cmd.name],keys)];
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

export function planMotion(model,index,cmd) {
  switch (cmd.op) {
    case 'property-set': case 'property-key': case 'property-remove': return planProperty(model,cmd);
    case 'material-set': case 'material-key': case 'material-remove': return planMaterial(model,index,cmd);
    case 'expression-set': case 'lip-sync': return editRecord(model,index,performanceClip(model,cmd),'clips');
    case 'motion-key': case 'motion-key-move': case 'motion-key-remove': return editKey(model,cmd);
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
    case 'motion-settings': {
      const patch=fields(cmd,'duration loop'), anim={...model.animation,...patch};
      if (!Object.keys(patch).length || ('loop' in patch && typeof patch.loop!=='boolean')) throw Error('请设置时间轴时长或循环');
      checkTracks(model.rig.parameters,anim.tracks,anim.duration);checkEvents(anim);
      for (const l of anim.layers??[]) checkLayer(l,anim.clips??[],anim.duration);
      return Object.entries(patch).map(([k,v])=>setValue(model,[...animationPath,k],v));
    }
    default:return null;
  }
}
