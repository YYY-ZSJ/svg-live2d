import {readDisplay,writeDisplay} from './interop-cubism.mjs';
import {readCubismMotion} from './interop-cubism-motion.mjs';
import {writeCubismMotion} from './interop-cubism-export.mjs';
import {exchangeFormat} from './cubism-files.mjs';
import {channelId,validParamId} from './parameter-id.mjs';
import {readPhysics} from './cubism-physics.mjs';
import {physicsSnapshot,reviewPhysics,physicsChoiceError} from './cubism-physics-review.mjs';
import {packPendulums} from './cubism-pendulums.mjs';
import {readPose,writePose} from './cubism-pose.mjs';
import {writePhysics} from './cubism-physics-export.mjs';
import {sequenceZip} from './export-zip.mjs';

function motionId(entry,used,prefix){
  const stem=(entry.role==='expression'?'exp_'+(entry.label??entry.index+1):'motion_'+entry.group+'_'+(entry.index+1));
  const base=prefix+(validParamId(entry.id)?entry.id:stem.replace(/[^\p{L}\p{N}_.-]/gu,'_'));
  let id=base;
  for(let i=2;used.has(id);i++)id=base+'_'+i;
  used.add(id);return id;
}

// Our archive stores native channel values as ordinary Overwrite curves.
// Keep any later Cubism blend or fade edit instead of flattening it back.
function restoreNative(model,entry,clip,report,meta){
  if(entry.native===undefined)return;
  const kind=entry.native,preset=kind==='expression',mix=clip.mix;
  const keep=reason=>report.losses.push('原生片段 '+clip.id+' '+reason+'，沿用文件的外部混合方式');
  const valid=preset?Object.keys(clip.tracks).length>0:kind==='motion'&&entry.role==='motion';
  if(!valid)return keep('标记与内容不符');
  if(mix.fadeIn||mix.fadeOut||mix.loop||mix.fps!=null&&mix.fps!==30||mix.effects)
    return keep('淡变、循环、帧率或联动已改变');
  const rules=[];
  for(const [id,r] of Object.entries(mix.channels)){
    if(r.target!=='Parameter'||r.mode!=='override'||r.partner||r.fadeIn!=null||r.fadeOut!=null)
      return keep(r.id+' 的通道或混合设置已改变');
    const channel=model.rig.parameters[id].channel??id;
    if(channel!==r.id||r.gain!==1||r.origin!==0)rules.push([channel,r]);
  }
  // Keep per-clip aliases in the import record, not the playback mixer.
  if(rules.length){
    if(!meta)return keep('缺少显示映射');
    (meta.ClipRules??=Object.create(null))[clip.id]=Object.fromEntries(rules);
  }
  if(preset){
    clip.performance={kind};
    if(entry.role==='expression'){
      for(const keys of Object.values(clip.tracks))if(keys.length===1&&keys[0].length===2)keys[0].push('linear');
    }
  }
  delete clip.mix;
  report.native=kind;
}

function staticPreset(clip){
  return !clip.events?.length&&Object.values(clip.tracks).every(keys=>
    keys.length===1&&keys[0][0]===0&&keys[0][2]==='linear');
}

function addClip(model,entry,options,id,meta){
  const expression=entry.role==='expression',format=expression?'cubism-exp3':'cubism-motion3';
  const label=entry.label||[entry.group,entry.name.split('/').at(-1).replace(/\.motion3\.json$/i,'')].filter(Boolean).join(' · ');
  const map=Object.create(null);
  for(const [source,rule] of Object.entries(entry.map??{})){
    const target=channelId(model.rig.parameters,rule.target);
    if(target)map[source]={...rule,target};
  }
  const config={...options,id,label,layer:undefined,map:{...map,...options.map}};
  if(expression&&config.duration==null)config.duration=entry.duration;
  for(const k of ['fadeIn','fadeOut'])if(config[k]==null&&entry[k]>=0)config[k]=entry[k];
  const {command,report}=readCubismMotion(model,format,entry.data,config,entry.timeKeys,entry.snapshot);
  const [clip]=command.commands;
  clip.mix.asset={file:entry.name,group:entry.group??'',groups:{...options.groups,...clip.mix.asset?.groups}};
  restoreNative(model,entry,clip,report,meta);
  return {clip,report:{file:entry.name,role:entry.role,group:entry.group,...report}};
}

// Physics files address stable native channels. Convert from the old
// native units to the new ones through their common external parameter.
function physicsOptions(bindings,rules,saved,options,losses){
  if(!bindings||!saved.size)return options;
  const map={...options.map};
  for(const [id,source] of saved){
    const {channel,min,max}=source;
    if(!validParamId(channel)||Object.hasOwn(options.map??{},channel))continue;
    const target=Object.hasOwn(bindings,id)?bindings[id]:null;
    if(!target){map[channel]=false;continue;}
    let next={target,source:[min,max]};
    if(source.gain!=null){
      const rule=rules?.[id],gain=(rule?.gain??1)/source.gain;
      next={target,gain,offset:(rule?.origin??0)-source.origin*gain};
    }
    // One physical input cannot be split between conflicting targets.
    if(!Object.hasOwn(map,channel))map[channel]=next;
    else if(map[channel]&&JSON.stringify(map[channel])!==JSON.stringify(next)){
      losses.push('物理通道 '+channel+' 有多个不同的映射，请在 map 中明确指定 '+channel);
      map[channel]=false;
    }
  }
  return {...options,map};
}

function checkTemplate(display,params,parameters){
  for(const [id,target] of Object.entries(display.bindings)){
    const row=params?.[id],source=row?.studio??row,p=parameters[target];
    if(!p||!Number.isFinite(source?.min))continue;
    const differences=[];
    if(!!source.repeat!==!!p.repeat)differences.push('循环插值');
    if(source.timePrecision!==p.timePrecision)differences.push('时间精度');
    if(differences.length)display.losses.push(id+' → '+target+' 的'+differences.join('和')+'不同，沿用目标参数设置，请复核动作');
  }
}

export function prepareAssets(model,collection,options={}){
  const {assets,groups,external}=collection,commands=[],losses=[...collection.losses],clips=[];
  const settings={...options,groups:{...groups,...options.groups}};
  if(options.prefix&&!/^[\p{L}_][\p{L}\p{N}_.-]*$/u.test(options.prefix))throw Error('片段前缀必须以文字或下划线开头');
  const paramData=assets.find(a=>a.role==='parameters')?.data;
  const saved=new Map();
  if(paramData){
    settings.parameters={...paramData,...options.parameters};
    settings.stableChannels=true;
    for(const [id,p] of Object.entries(paramData))if(p?.studio)saved.set(id,p.studio);
  }
  const working={...model,rig:{...model.rig,parameters:{...model.rig.parameters}}};
  const cdi=assets.find(a=>a.role==='display');
  let display,meta;
  if(cdi){
    try{
      const channels=options.parameters?new Map([...saved].filter(([id])=>!Object.hasOwn(options.parameters,id))):saved;
      const result=readDisplay(model,cdi.data,settings,channels);display=result.report;
      for(const cmd of result.command.commands){
        if(cmd.op==='param.set')working.rig.parameters[cmd.id]=cmd.value;
        if(cmd.op==='interop.meta')meta=cmd.value;
        commands.push(cmd);
      }
      if(paramData)checkTemplate(display,paramData,working.rig.parameters);
    }catch(error){losses.push(cdi.name+' · '+error.message);}
  }
  let pose;
  const switchFile=assets.find(a=>a.role==='pose');
  if(switchFile){
    try{
      const result=readPose(working,switchFile.data,settings,switchFile.settings);
      pose=result.report;
      working.rig.partSwitches=[...model.rig.partSwitches??[]];
      for(const cmd of result.command.commands){
        if(cmd.op==='param.set')working.rig.parameters[cmd.id]=cmd.value;
        if(cmd.op==='partSwitch.set')working.rig.partSwitches.push(cmd.value);
        commands.push(cmd);
      }
    }catch(error){losses.push(switchFile.name+' · '+error.message);}
  }
  const used=new Set(model.animation.clips?.map(c=>c.id));
  for(const entry of assets){
    if(!['motion','expression'].includes(entry.role))continue;
    try{
      const id=motionId(entry,used,options.prefix??'');
      const config=entry.groups?{...settings,groups:{...groups,...entry.groups,...options.groups}}:settings;
      const {clip,report}=addClip(working,entry,config,id,meta);
      commands.push(clip);clips.push(report);
    }catch(error){losses.push(entry.name+' · '+error.message);}
  }
  let physics;
  const asset=assets.find(a=>a.role==='physics');
  const review=reviewPhysics(collection,options.physics3);
  if(asset||collection.pendulums!==undefined){
    working.animation={...model.animation,clips:[...model.animation.clips??[],...commands.filter(c=>c.op==='motion-clip')]};
    try{
      const links=physicsOptions(display?.bindings,meta?.SourceRules,saved,settings,losses);
      const result=readPhysics(working,asset?.data,links,collection.pendulums,review.selected);
      if(result.command)commands.push(...result.command.commands);
      physics=result.report;
      physics.losses=review.issues.map(row=>row.issue).concat(physics.losses);
    }catch(error){
      if(review.selected.size)throw physicsChoiceError(error.message);
      losses.push((collection.pendulums!==undefined?'assets.json':asset.name)+' · '+error.message);
    }
  }
  const report={display,clips,external,groups:settings.groups,physics,pose,losses};
  return {command:commands.length?{op:'batch',commands}:null,report};
}

function exportedParameters(model,display){
  const params=Object.create(null),meta=model.interop?.['cubism-cdi3'];
  for(const {Id} of display.Parameters){
    const key=meta?.Links?.[Id]??Id,paramsById=model.rig.parameters;
    const id=channelId(paramsById,key),parameter=id&&paramsById[id];
    if(!parameter)continue;
    const {min,max,default:neutral}=parameter;
    const binding=model.animation.clips?.map(c=>c.mix?.channels?.[id]).find(r=>r&&(r.id===Id||r.partner?.id===Id));
    const rule=binding?.partner?.id===Id?binding.partner:binding;
    const {gain=1,origin=0}=rule??{};
    const source=v=>(v-origin)/gain,a=source(min),b=source(max);
    const neutralValue=neutral??Math.min(max,Math.max(0,min));
    const publicRange=key===Id||rule?{min:Math.min(a,b),max:Math.max(a,b),default:source(neutralValue)}:{};
    // A display ID need not have a motion curve or share its native unit.
    // Physics and saved motion bindings refer to this stable Studio channel.
    const {label,unit,repeat,timePrecision}=parameter;
    const bindingRule=meta?.SourceRules?.[Id]??rule;
    if(key!==Id||gain!==1||origin!==0||unit||repeat||timePrecision||meta?.SourceRules?.[Id])
      publicRange.studio={channel:key,min,max,default:neutralValue,label,unit,repeat,timePrecision,
        gain:bindingRule?.gain,origin:bindingRule?.origin};
    params[Id]=publicRange;
  }
  return params;
}

// A track authored after import has no mix rule. Reuse the recorded external
// units only when exactly one display ID points to its stable channel.
function displayRules(parameters){
  const rules=new Map();
  for(const [id,{studio}] of Object.entries(parameters)){
    const channel=studio?.channel??id;
    const rule=studio?.gain!=null?{id,mode:'override',gain:studio.gain,origin:studio.origin}:null;
    rules.set(channel,rules.has(channel)?null:rule);
  }
  return rules;
}

function savedBindings(model,channels){
  const map=Object.create(null);
  for(const [name,rule] of Object.entries(channels)){
    const target=model.rig.parameters[name].channel??name;
    for(const row of [rule,rule.partner].filter(Boolean))
      map[row.id]={target,gain:row.gain,offset:row.origin};
  }
  return Object.keys(map).length?{Map:map}:{};
}

function expressionEntry(clip,entry,data,timeKeys,time){
  const item={Name:clip.label??clip.id,Duration:clip.duration,...entry};
  if(!timeKeys)return item;
  const rows=data.Parameters.filter(row=>Object.hasOwn(timeKeys,row.Id));
  const Parameters=Object.fromEntries(rows.map(({Id,Value,Blend})=>[Id,{Value,Blend}]));
  item.TimeKeys=timeKeys;
  item.Snapshot={Time:Math.min(clip.duration,time??0),Parameters};
  return item;
}

const json=value=>new Blob([JSON.stringify(value,null,2)],{type:'application/json'});
export async function exportAssets(model,options={}){
  const zip=sequenceZip(),clips=[],losses=[],groups=Object.create(null);
  const refs={DisplayInfo:'display.cdi3.json',Parameters:'parameters.json',Motions:Object.create(null),Expressions:[]};
  const display=writeDisplay(model),parameters=exportedParameters(model,display.data),rules=displayRules(parameters);
  await zip.add(refs.DisplayInfo,json(display.data));
  await zip.add(refs.Parameters,json(parameters));
  for(const clip of model.animation.clips??[]){
    if(options.ids&&!options.ids.includes(clip.id))continue;
    const native=clip.mix?undefined:clip.performance?.kind??'motion';
    const expression=clip.mix?.source==='cubism-exp3'||native==='expression'&&staticPreset(clip);
    const asset=clip.mix?.asset;
    const format=expression?'cubism-exp3':'cubism-motion3';
    const File=(expression?'expressions/':'motions/')+(clips.length+1)+(expression?'.exp3.json':'.motion3.json');
    try{
      const {data,report,timeKeys,channels}=writeCubismMotion(model,format,{...options,id:clip.id},rules);
      const entry={File,Order:clips.length,ClipId:clip.id,Label:clip.label,...savedBindings(model,channels)};
      if(native==='expression'||native==='motion')entry.Native=native;
      for(const [key,ids] of Object.entries(asset?.groups??{})){
        if(groups[key]&&JSON.stringify(ids)!==JSON.stringify(groups[key]))
          (entry.Groups??=[]).push({Name:key,Ids:ids,Target:'Parameter'});
        else groups[key]=ids;
      }
      if(expression)refs.Expressions.push(expressionEntry(clip,entry,data,timeKeys,options.time));
      else (refs.Motions[asset?.group??'Studio']??=[]).push(entry);
      await zip.add(File,json(data));clips.push({file:File,...report});
    }catch(error){losses.push(clip.id+' · '+error.message);}
  }
  const Groups=Object.entries(groups).map(([Name,Ids])=>({Name,Ids,Target:'Parameter'}));
  let physics,Pendulums,PhysicsSnapshot;
  if(model.rig.pendulums?.length){
    Pendulums=packPendulums(model);
    let converted;
    try{converted=writePhysics(model,{},rules);}
    catch(error){physics={nativeChains:Pendulums.length,losses:['独立 physics3 · '+error.message]};}
    if(converted){
      physics={...converted.report,nativeChains:Pendulums.length,
        losses:converted.report.losses.map(item=>'独立 physics3 · '+item)};
      PhysicsSnapshot=physicsSnapshot(converted.data);
      refs.Physics='dynamics.physics3.json';
      await zip.add(refs.Physics,json(converted.data));
    }
  }
  let pose,Switches;
  if(model.rig.partSwitches?.length){
    const result=writePose(model,options,rules);
    refs.Pose='parts.pose3.json';pose=result.report;Switches=result.saved;
    await zip.add(refs.Pose,json(result.data));
  }
  const report={display:display.report,clips,physics,pose,losses};
  await zip.add('assets.json',json({format:exchangeFormat,version:1,FileReferences:refs,Groups,Switches,Pendulums,PhysicsSnapshot}));
  await zip.add('report.json',json(report));
  return {file:zip.finish(),report};
}
