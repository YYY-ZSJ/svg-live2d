import {fields} from './ai-cues.mjs';
import {faceMapping} from './face-response.mjs';
import {channelId} from './parameter-id.mjs';
import {mouthChannels,readVisemes} from './viseme-cues.mjs';
import {visemeClip} from './viseme-bake.mjs';
import {soundCommand,voiceTakeCommand} from './performance-clips.mjs';
import {resourceWav} from './performance-wav.mjs';

function mouthTargets(model){
  const params=model.rig.parameters,mapping=faceMapping(params);
  const {wide,round,closed}=mapping;
  const open=mapping.mouth??channelId(params,'mouthOpen');
  return Object.fromEntries(Object.entries({open,wide,round,closed}).filter(([,id])=>id));
}

function timedMouth(model,{id,cues,duration,transition,channels=mouthTargets(model)}){
  fields(channels,mouthChannels,'performance.mouth.channels');
  if(!channels.open)throw Error('需要开口参数，请指定 mouth.channels.open');
  if(Object.keys(channels).length===mouthChannels.length)
    return visemeClip(model,{id,cues,duration,transition,channels});
  // Single-opening avatars and partial mouth rigs retain their real channels.
  // Do not add unbound parameters merely to fill a four-track file.
  const parsed=readVisemes(cues,{duration,transition}),tracks={};
  for(const [key,target] of Object.entries(channels)){
    const p=model.rig.parameters[target];
    if(typeof target!=='string'||!Object.hasOwn(model.rig.parameters,target)||p.min>0||p.max<1||p.repeat||Object.hasOwn(tracks,target))
      throw Error('口形通道需要不同且覆盖 0–1 的非循环参数 '+target);
    tracks[target]=parsed.tracks[key];
  }
  return {op:'motion-clip',id,duration:parsed.duration,tracks};
}

function voiceCommands(model,voice,id,start,manual){
  if(!voice.data)throw Error('请提供 WAV 文件或 data');
  const uri='audio/'+id+'.wav',data=voice.data;
  if(model.resources?.[uri]&&model.resources[uri].data!==data)throw Error('同名语音资源冲突，请另起 ID');
  const common={id,start,uri,data,layer:id};
  if(manual){
    if(voice.parameter!==undefined||voice.settings!==undefined)throw Error('时间标记与自动包络设置不能同时使用');
    return soundCommand(model,common).commands;
  }
  const parameter=voice.parameter??mouthTargets(model).open;
  return voiceTakeCommand(model,{...common,parameter,settings:voice.settings}).commands;
}

export function dialoguePlan(model,{mouth,voice},emit,summary){
  const here='performance.';
  if(mouth!==undefined)fields(mouth,['id','start','cues','channels','duration','transition'],here+'mouth');
  if(voice!==undefined)fields(voice,['id','start','data','parameter','settings'],here+'voice');
  const id=voice?.id??mouth?.id??'talk',start=voice?.start??mouth?.start??0;
  if(mouth?.id!==undefined&&mouth.id!==id||mouth?.start!==undefined&&mouth.start!==start)
    throw Error('同一段嘴形与声音需共用 id 和 start');
  if(!Number.isFinite(start)||start<0)throw Error('起点需要非负秒数');
  if(model.animation.clips?.some(c=>c.id===id)||model.animation.layers?.some(l=>l.id===id)||summary.recording?.id===id)
    throw Error('动作或混合层 ID 已占用 '+id);
  let duration=mouth?.duration;
  if(voice){
    try{
      const commands=voiceCommands(model,voice,id,start,mouth!==undefined);
      const seconds=resourceWav(commands.find(c=>c.op==='resource-set')).duration;
      if(duration!==undefined&&duration!==seconds)throw Error('口形时长与原声不一致');
      duration=seconds;
      commands.forEach(cmd=>emit(cmd,here+'voice'));
      summary.voice={id,seconds};
    }catch(error){error.at??=here+'voice';throw error;}
  }
  if(!mouth)return;
  const clip=timedMouth(model,{...mouth,id,duration});
  const finish=start+clip.duration;
  if(finish>model.animation.duration+1e-9)throw Error('口形时段超出主时间轴');
  emit(clip,here+'mouth');
  if(!voice)emit({op:'motion-layer',id,clip:id,start,end:Math.min(model.animation.duration,finish)},here+'mouth');
  const tracks=Object.values(clip.tracks);
  summary.mouth={id,tracks:tracks.length,keys:tracks.reduce((n,t)=>n+t.length,0)};
}
