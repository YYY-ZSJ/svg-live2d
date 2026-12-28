import {channelId} from './parameter-id.mjs';
import {parameterTrack,parameterValue} from './parameter-cycle.mjs';
import {mouthChannels,readVisemes,visemeFormat} from './viseme-cues.mjs';

export function mouthBinding(model,channels,clip){
  if(clip?.performance?.kind==='expression')throw Error('请使用动作或声音片段，表情预设不能写入口形');
  const params=model.rig.parameters;
  const names=mouthChannels.map(k=>channels?.[k]??channelId(params,k)??k);
  if(new Set(names).size!==names.length)throw Error('口形需要四个不同通道');
  for(const name of names){
    const p=params[name];
    if(typeof name!=='string'||!Object.hasOwn(params,name)||p.min>0||p.max<1||p.repeat)
      throw Error('请先配置覆盖 0–1 的非循环口形参数 '+name);
    if(clip?.mix?.channels[name])throw Error('通道有独立混合规则，请在单独的片段制作口形 '+name);
  }
  return Object.fromEntries(mouthChannels.map((k,i)=>[k,names[i]]));
}

export function visemeClip(model,cmd){
  const old=model.animation.clips?.find(c=>c.id===cmd.id);
  const binding=mouthBinding(model,cmd.channels,old),tracks={...old?.tracks};
  const parsed=readVisemes(cmd.cues,{duration:cmd.duration??old?.duration,transition:cmd.transition});
  for(const k of mouthChannels)tracks[binding[k]]=parsed.tracks[k];
  return {op:'motion-clip',id:cmd.id,label:cmd.label??old?.label??cmd.id,duration:parsed.duration,tracks};
}

// Keep the four original timelines independent, including missing keys and Bézier handles.
export function visemeFile(clip,binding){
  const tracks=Object.fromEntries(mouthChannels.map(k=>[k,clip.tracks[binding[k]]]));
  if(mouthChannels.some(k=>!tracks[k]?.length))throw Error('请先生成四条口形参数轨');
  return {format:visemeFormat,version:1,duration:clip.duration,tracks:structuredClone(tracks)};
}

export function mouthTimes(clip,binding){
  const times=new Set();
  for(const name of Object.values(binding))for(const key of clip.tracks[name]??[])times.add(key[0]);
  return [...times].sort((a,b)=>a-b);
}

export function mouthFrame(model,clip,binding,time){
  if(!Number.isFinite(time)||time<0||time>clip.duration)throw Error('校音时刻超出片段');
  const values={};
  for(const [k,name] of Object.entries(binding)){
    const p=model.rig.parameters[name],keys=clip.tracks[name];
    const value=keys?parameterTrack(p,keys,time,'smooth',p.timePrecision):p.default??0;
    values[k]=parameterValue(p,value);
  }
  return values;
}

export function editMouth(model,clip,binding,{time,to=time,values={},remove=false}){
  const previous=mouthFrame(model,clip,binding,time),times=mouthTimes(clip,binding);
  const commands=[],insert=!times.includes(time);
  if(insert&&(remove||to!==time))throw Error('此处没有口形键');
  if(to!==time&&times.includes(to))throw Error('目标时刻已有口形键');
  for(const [k,name] of Object.entries(binding)){
    const target={clip:clip.id,name,time},keys=clip.tracks[name],keyed=keys?.some(key=>key[0]===time);
    if(remove){
      if(!keyed)continue;
      if(keys.length===1)throw Error('需为每个通道保留一个键');
      commands.push({op:'motion-key-remove',...target});
      continue;
    }
    if(to!==time&&keyed)commands.push({op:'motion-key-move',...target,to});
    if(Object.hasOwn(values,k)&&(insert||values[k]!==previous[k]))
      commands.push({op:'motion-key',...target,time:to,value:values[k]});
  }
  if(!commands.length)throw Error('此处口形未改变');
  return {op:'batch',expectRevision:model.revision,commands};
}
