import {repeatKeys} from './ai-key-repeat.mjs';
import {checkCurve,frameKeys,keyRounder,rowAt,rowPath} from './ai-key-curves.mjs';
import {propertyChannels} from './property-tracks.mjs';
import {fields} from './ai-cues.mjs';

function columnRows(path,times,values,indices){
  if(!Array.isArray(values)||values.length!==times.length)throw Error(path+' 需要 '+times.length+' 个值，缺键写 null');
  const rows=[];
  for(const [i,v] of values.entries()){
    if(v===null)continue;
    if(!Number.isFinite(v))throw Object.assign(Error('请填数值或 null'),{at:path+'['+i+']'});
    rows.push([times[i],v]);
    indices?.push(i);
  }
  if(!rows.length)throw Error(path+' 需要至少一个值');
  return rows;
}

function addColumns(tracks,times,columns,params){
  if(!columns||typeof columns!=='object'||Array.isArray(columns)||!Object.keys(columns).length)
    throw Error('keys.columns 需要与 times 对应的参数值列表');
  for(const [id,values] of Object.entries(columns)){
    const path='keys.columns.'+id;
    if(Object.hasOwn(params,id))throw Error(path+' 与 params 重复');
    tracks[id]=columnRows(path,times,values);
  }
}

function boneEntries(value,path){
  if(!value||typeof value!=='object'||Array.isArray(value)||!Object.keys(value).length)
    throw Object.assign(Error('需要非空的骨骼或通道分组'),{at:path});
  return Object.entries(value);
}

function checkTimes(times,path){
  if(!Array.isArray(times)||!times.length||times.some((v,i)=>!Number.isFinite(v)||v<0||i>0&&v<=times[i-1]))
    throw Error(path+' 需要递增的非负时刻');
}

const relative=new Map([['dx','x'],['dy','y'],['dAngle','angle']]);

function boneColumns(bones,times,columns,defaultCurve){
  const result=[],direct=new Map();
  let shared=false;
  for(const [target,group] of boneEntries(bones,'keys.bones')){
    const path='keys.bones.'+target;
    if(!group||Array.isArray(group)||typeof group!=='object')throw Error(path+' 需要通道分组');
    const {times:local,curve,...channels}=group;
    if(local!==undefined)checkTimes(local,path+'.times');
    checkCurve(curve,path+'.curve');
    const clock=local??times,source=new Map();
    let used=false;
    for(const [key,values] of boneEntries(channels,path)){
      const at=path+'.'+key,channel=relative.get(key)??key;
      if(!propertyChannels.bone.includes(channel))
        throw Object.assign(Error('骨骼通道可用 '+[...propertyChannels.bone,...relative.keys()].join(' ')),{at});
      const item={target,key,channel,relative:relative.has(key),at,curve};
      if(typeof values?.copy==='string'){
        result.push({...item,copy:values});
        continue;
      }
      const indices=clock&&Array.isArray(values)&&!values.some(Array.isArray)?[]:undefined;
      const rows=indices?columnRows(at,clock,values,indices):values;
      if(!Array.isArray(rows)||!rows.length)throw Object.assign(Error('需要非空的关键帧列表或 copy'),{at});
      if(indices)used=true;
      const track={...item,curve:curve??defaultCurve,rows,indices};
      source.set(key,track);
      result.push(track);
    }
    if(local!==undefined&&!used)throw Error(path+'.times 需要至少一列骨骼值');
    if(local===undefined&&used)shared=true;
    direct.set(target,source);
  }
  if(times&&columns===undefined&&!shared)throw Error('keys.times 需要至少一列骨骼或参数值');
  return {result,direct};
}

function copyBones({result,direct}){
  for(const item of result)if(item.copy){
    const source=direct.get(item.copy.copy)?.get(item.key);
    item.rows=copyKeys(item.copy,source?.rows,item.at);
    item.curve??=source.curve;
  }
  return result;
}

export function offsetRows(rows,{channel,at,indices},bone){
  return rows.map((row,i)=>{
    const source=rowPath(at,i,indices),[time,value,...curve]=rowAt(row,source);
    if(!Number.isFinite(value))throw Object.assign(Error('骨骼偏移需要数值'),{at:source});
    return [time,bone[channel]+value,...curve];
  });
}

function addMotion(direct,params,from,channels){
  const source=from?.animation??from,tracks=source?.tracks;
  if(!tracks||typeof tracks!=='object'||Array.isArray(tracks))
    throw Error('keys.from 需要包含 tracks 或 animation.tracks 的动作对象。只有 CLI 能读取文件名');
  if(channels===undefined&&['layers','propertyTracks','events','clips'].some(k=>Object.keys(source[k]??{}).length))
    throw Error('keys.from 含其他动作内容。用 channels 明确只取主轴参数，整套迁移用 transfer');
  const ids=channels===undefined?Object.keys(tracks):channels;
  if(!Array.isArray(ids)||!ids.length||ids.some(k=>typeof k!=='string'||!k))
    throw Error('keys.channels 需要非空的源参数名列表');
  for(const id of ids){
    if(!Object.hasOwn(tracks,id))throw Error('keys.from 找不到参数轨 '+id);
    if(Object.hasOwn(params,id)||Object.hasOwn(direct,id))throw Error('keys.from 重复指定 '+id);
    if(!Array.isArray(tracks[id]))throw Error('keys.from 参数轨 '+id+' 需要键列表');
    direct[id]=tracks[id];
  }
}

function copyKeys(spec,source,path){
  const {delay=0,gain=1,center=0,offset=0,lockStart=false,lockEnds=false,digits,set=[],drop=[]}=
    fields(spec,['copy','delay','gain','center','offset','lockStart','lockEnds','digits','set','drop'],path);
  if(!Array.isArray(source)||!source.length)throw Object.assign(Error('copy 需要同批直接写入的参数轨或同名骨通道，不能引用另一条复制轨'),{at:path+'.copy'});
  if(![delay,gain,center,offset].every(Number.isFinite)||typeof lockStart!=='boolean'||typeof lockEnds!=='boolean'||!Array.isArray(set)||!Array.isArray(drop))
    throw Error(path+' 需要有限的延迟、增益、中心和偏移，lockStart 和 lockEnds 为布尔值，set 和 drop 为列表');
  const round=keyRounder(digits,path);
  const rows=new Map();
  let last=-Infinity;
  for(const [i,key] of source.entries()){
    if(!Array.isArray(key)||!Number.isFinite(key[0])||!Number.isFinite(key[1]))throw Error(path+' 的复制源需要数值键');
    const [t,v,...curve]=key;
    const held=lockStart&&i===0||lockEnds&&(i===0||i===source.length-1);
    const time=held||!delay?t:round(t+delay);
    if(time<=last)throw Error(path+' 时刻重合或倒序。检查源轨、延迟、精度和锁定的首末键');
    last=time;
    rows.set(time,[time,round((gain===1?v:center+(v-center)*gain)+offset),...curve]);
  }
  for(const [i,t] of drop.entries())if(!rows.delete(t))
    throw Object.assign(Error('drop 需要复制后已有的时刻，每刻一次'),{at:path+'.drop['+i+']'});
  if(!rows.size)throw Error(path+' 不能移除全部复制键');
  const edited=new Set();
  for(const [i,row] of set.entries()){
    const original=rows.get(row?.[0]);
    if(!Array.isArray(row)||!original||row.length<2||row.length>3||edited.has(row[0]))
      throw Object.assign(Error('set 需要复制后已有的时刻、值和可选曲线，每刻一次'),{at:path+'.set['+i+']'});
    rows.set(row[0],row.length===2?[...row,...original.slice(2)]:row);
    edited.add(row[0]);
  }
  return [...rows.values()];
}

// Expand before the document trial. Native keys remain editable and use the normal clock precision.
export function keyPatterns(spec){
  const {clip,params={},props,bones,times,columns,from,channels,snap,fps,curve,repeat,guard,member,firstPose=false}=
    fields(spec,['clip','params','props','bones','times','columns','from','channels','snap','firstPose','fps','curve','repeat','guard','member'],'keys');
  if(!params||typeof params!=='object'||Array.isArray(params))throw Error('keys.params 需要按通道 ID 分组');
  if(typeof firstPose!=='boolean'||firstPose&&clip!==undefined)throw Error('keys.firstPose 是主轴上的布尔选项');
  const direct=Object.create(null);
  for(const [name,rows] of Object.entries(params))if(Array.isArray(rows))direct[name]=rows;
  if(times!==undefined||columns!==undefined)checkTimes(times,'keys.times');
  checkCurve(curve,'keys.curve');
  if(from!==undefined&&(fps!==undefined||curve!==undefined))throw Error('keys.from 保留原时钟与曲线，不能同时指定 fps 或 curve');
  if(columns!==undefined||times!==undefined&&bones===undefined)addColumns(direct,times,columns,params);
  if(from!==undefined||channels!==undefined)addMotion(direct,params,from,channels);
  const grouped=bones!==undefined?boneColumns(bones,times,columns,curve):undefined;
  repeatKeys(repeat,fps,grouped?.direct??new Map(),direct);
  const tracks=Object.assign(Object.create(null),params,direct);
  for(const [name,row] of Object.entries(params)){
    if(Array.isArray(row))continue;
    if(typeof row?.copy!=='string')throw Error('keys.params.'+name+' 需要关键帧列表或 copy');
    tracks[name]=copyKeys(row,direct[row.copy],'keys.params.'+name);
  }
  if(member!==undefined&&(!clip||typeof member!=='string'||!member.trim()||Object.keys(tracks).length!==1))
    throw Error('keys.member 需要指定片段 clip、一个目标参数和外部成员 ID');
  if(guard!==undefined&&(!Array.isArray(guard)||guard.length!==2||
    !guard.every(t=>Number.isFinite(t)&&t>=0&&(fps===undefined||Number.isSafeInteger(t)))||guard[0]>=guard[1]))
    throw Error('keys.guard 需要递增的两个非负时刻，指定 fps 时用整数帧号');
  return frameKeys({clip,params:tracks,props,firstPose,snap,fps,curve,guard,member,
    ...grouped&&{bones:copyBones(grouped)}});
}

export function openingPose(tracks,pose){
  const values=[];
  for(const [id,rows] of Object.entries(tracks)){
    const key=rows.find(r=>r?.[0]===0);
    if(!key)continue;
    if(Object.hasOwn(pose,id))throw Error('keys.firstPose 与手动姿态重复 '+id);
    values.push([id,key[1]]);
  }
  if(!values.length)throw Error('keys.firstPose 需要本次请求中的 0 秒参数键');
  return {...pose,...Object.fromEntries(values)};
}
