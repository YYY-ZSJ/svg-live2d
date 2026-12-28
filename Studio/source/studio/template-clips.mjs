import {mapKeys,propertyMapper} from './template-properties.mjs';

function channelKeys(keys,axis,rule){
  if(rule?.mode==='multiply')return keys;
  return mapKeys(keys,rule?.mode==='add'?v=>v*axis.factor:axis.convert);
}
function channelRule(rule,axis){
  const result={...rule,origin:axis.convert(rule.origin),gain:axis.factor*rule.gain};
  if(rule.partner){
    const p=rule.partner;
    result.partner={...channelRule(p,axis),keys:channelKeys(p.keys,axis,p)};
  }
  return result;
}
function motionChannels(clip,axis,skip){
  const tracks=Object.create(null),mix=clip.mix&&{...clip.mix,channels:Object.create(null)};
  for(const [name,keys] of Object.entries(clip.tracks)){
    const p=axis(name),rule=clip.mix?.channels[name];
    if(!p||Object.hasOwn(tracks,p.name)){skip('缺少参数或目标重复 '+name);continue;}
    tracks[p.name]=channelKeys(keys,p,rule);
    if(rule)mix.channels[p.name]=channelRule(rule,p);
  }
  const data={tracks};
  if(mix)data.mix=mix;
  if(clip.baked)data.baked=true;
  if(clip.performanceKind==='expression'&&Object.keys(tracks).length)data.performance={kind:'expression'};
  if(clip.performanceKind==='audio')skip('声音资源与播放位置未打包，请在目标工程中重新指定');
  if(clip.performanceKind==='wav-envelope')skip('仅保留口型键，原录音和重新生成设置未迁移');
  if(clip.layerCount)skip('只保存主轴直接键，未打包 '+clip.layerCount+' 个混合层');
  return data;
}
function propertyCommands(clip,id,convert,skip){
  const commands=[],seen=new Set();
  for(const row of clip.propertyTracks??[]){
    try{
      const value=convert(row,clip.duration);
      const token=JSON.stringify([value.kind,value.target,value.channel]);
      if(seen.has(token))throw Error('目标有同名属性轨');
      seen.add(token);commands.push({op:'property-set',clip:id,id:row.id,value});
    }catch(e){skip(row.id+'　'+e.message);}
  }
  return commands;
}

export function transferClips(template,animation,links,options,report){
  const used=new Set((animation.clips??[]).map(c=>c.id)),convert=propertyMapper(template,links,options);
  for(const clip of template.clips){
    const id=(options.prefix??'copy-')+clip.id;
    if(used.has(id)){report.skipped.push('片段 '+id+' 已存在');continue;}
    const skip=text=>report.skipped.push(id+' / '+text);
    const data=motionChannels(clip,links.axis,skip),count=Object.keys(data.tracks).length;
    const properties=propertyCommands(clip,id,convert,skip),colors=[];
    for(const row of clip.materials??[]){
      const target=options.parts?.[row.target]??row.target;
      if(!links.index.has(target)){skip(row.id+'　缺少材质部件 '+target);continue;}
      colors.push({op:'material-set',owner:'clip',clip:id,id:row.id,value:{...row,target}});
    }
    const events=(clip.events??[]).map(e=>{
      const point=e.payload?.point;
      if(typeof point!=='string'||!options.attachments?.[point])return e;
      return {...e,payload:{...e.payload,point:options.attachments[point]}};
    });
    if(!count&&!properties.length&&!colors.length&&!events.length){
      skip('片段无可匹配轨道');continue;
    }
    used.add(id);
    const command={op:'motion-clip',id,label:clip.label??id,duration:clip.duration,...data,events};
    report.commands.push(command,...properties,...colors);
    report.notes.push('片段 '+id+'　'+count+' 条参数轨，'+properties.length+' 条属性轨，'+colors.length+' 条材质轨，'+events.length+' 个事件');
  }
}
