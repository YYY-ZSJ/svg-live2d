import {audioClip,envelopeSettings,mouthKeys,resourceWav} from './performance-wav.mjs';

const entries=object=>object&&typeof object==='object'&&!Array.isArray(object)?Object.entries(object):[];
const inRange=(p,x)=>Number.isFinite(x)&&x>=p.min&&x<=p.max;
const findClip=(model,id)=>model.animation.clips?.find(c=>c.id===id);

export function performanceClip(model,cmd) {
  const old=findClip(model,cmd.id),kind=cmd.op==='expression-set'?'expression':cmd.op==='audio-clip'?'audio':'wav-envelope';
  if(old&&old.performance?.kind!==kind)throw Error('目标 ID 属于另一种片段，请另起 ID');
  if(kind==='expression'){
    const values=entries(cmd.values);
    if(!values.length)throw Error('请为表情指定至少一个参数');
    const tracks=Object.fromEntries(values.map(([name,v])=>[name,[[0,v,'linear']]]));
    return {op:'motion-clip',id:cmd.id,label:cmd.label??old?.label??cmd.id,duration:old?.duration??1,tracks,performance:{kind}};
  }
  const asset=model.resources?.[cmd.uri];
  if(cmd.sha256!==undefined&&asset?.sha256!==cmd.sha256)throw Error('录音资源版本发生变化');
  const wav=resourceWav(asset);
  if(kind==='audio')return {op:'motion-clip',id:cmd.id,label:cmd.label??old?.label??cmd.id,
    duration:wav.duration,performance:{kind,uri:cmd.uri,sha256:asset.sha256}};
  const p=model.rig.parameters[cmd.parameter];
  if(!p||!Object.hasOwn(model.rig.parameters,cmd.parameter))throw Error('请指定已有的口型参数');
  const settings=envelopeSettings(cmd.settings),closed=cmd.closed??p.min,open=cmd.open??p.max;
  if(!inRange(p,closed)||!inRange(p,open))throw Error('张闭口数值超出参数范围');
  const tracks={...old?.tracks};
  if(old?.performance.parameter!==cmd.parameter&&old?.performance.parameter)delete tracks[old.performance.parameter];
  tracks[cmd.parameter]=mouthKeys(wav,settings,closed,open);
  const performance={kind,parameter:cmd.parameter,uri:cmd.uri,sha256:asset.sha256,closed,open,settings};
  return {op:'motion-clip',id:cmd.id,label:cmd.label??old?.label??cmd.id,duration:wav.duration,tracks,performance};
}

export function validatePerformance(model) {
  for(const c of model.animation.clips??[]){
    const source=c.performance;
    if(source===undefined)continue;
    if(source.kind==='expression'){
      if(!Object.keys(c.tracks).length)throw Error('表情需要至少一条参数轨道');
      continue;
    }
    const p=model.rig.parameters[source.parameter],r=model.resources?.[source.uri];
    if(!audioClip(c))throw Error('未知表演片段类型');
    if(!r||r.sha256!==source.sha256)throw Error('录音与口型来源不一致，请在同一事务重新生成相关片段或先移除引用');
    if(c.duration!==resourceWav(r).duration)throw Error('声音片段时长应匹配原声，剪辑与变速请设置混合层');
    if(source.kind==='audio')continue;
    if(!p||!Object.hasOwn(c.tracks,source.parameter))throw Error('口型生成记录引用了不存在的参数轨');
    if(!inRange(p,source.closed)||!inRange(p,source.open)||source.closed===source.open)throw Error('口型张闭设置无效');
    envelopeSettings(source.settings);
  }
}

// Resource bytes, generated keys and playback placement commit (or roll back) together.
export function voiceTakeCommand(model,{id,parameter,uri,data,start=0,layer=id+'-take',settings,closed,open}) {
  return placeAudio(model,{id,uri,data,start,layer}, {op:'lip-sync',id,parameter,uri,settings,closed,open});
}

export function soundCommand(model,{id,uri,data,start=0,layer=id+'-sound',label,volume=1,pan=0}){
  if(findClip(model,id))throw Error('片段 ID 已存在 '+id);
  if(model.resources?.[uri]&&model.resources[uri].data!==data)throw Error('同名资源的内容不同，请另起文件名');
  return placeAudio(model,{id,uri,data,start,layer},{op:'audio-clip',id,uri,label},{volume,pan});
}

function placeAudio(model,{id,uri,data,start,layer},clip,sound={}){
  const resource={op:'resource-set',uri,mime:'audio/wav',data};
  const wav=resourceWav(resource);
  if(!Number.isFinite(start)||start<0||start+wav.duration>model.animation.duration+1e-9)throw Error('这段录音放不进主时间轴，请先延长主轴或调整开始时间');
  if(model.animation.layers?.some(l=>l.id===layer&&l.clip!==id))throw Error('拟用的混合层 ID 已分配给其他片段');
  return {op:'batch',expectRevision:model.revision,commands:[
    resource,clip,
    {op:'motion-layer',...sound,id:layer,clip:id,start,end:Math.min(model.animation.duration,start+wav.duration),offset:0,rate:1,mode:'override',weight:1,enabled:true,loop:false,fadeIn:0,fadeOut:0}
  ]};
}
