import {motionEventsBetween} from './motion-events.mjs';
import {pendulumOutputIds} from './pendulum-planar.mjs';
import {mapParameter,cubismParameters} from './cubism-parameters.mjs';
import {channelId} from './parameter-id.mjs';
import {eventText} from './interop-cubism-export.mjs';
import {maxJson} from './interop-asset-file.mjs';
import {poseMap} from './cubism-pose-motion.mjs';

// Bound both the clock and the total number of retained scalar samples.
const maxFrames=65534,maxValues=1024*1024;
const fields=['channels','from','to','fps','tolerance','face'];

export function bakeIssue(field,message,hint){
  return Object.assign(Error(message),{at:'asset.options.bake'+(field?'.'+field:''),hint});
}

function animatedChannels({animation,rig},from,to,losses){
  const channels=new Set(),active=new Set((rig.sliders??[]).map(s=>s.clip));
  for(const layer of animation.layers??[]){
    if(layer.enabled&&layer.weight&&layer.end>=from&&layer.start<=to)active.add(layer.clip);
  }
  function collect(owner){
    for(const id of Object.keys(owner.tracks))channels.add(id);
    const name=owner.id??'主轴';
    if(owner.propertyTracks?.length||owner.materials?.length)
      losses.push(name+' 的骨、材质或其他直接属性不在参数曲线内');
    if(['audio','wav-envelope'].includes(owner.performance?.kind))
      losses.push(name+' 只可带出参数表演，声音及混音设置需另备');
  }
  collect(animation);
  for(const clip of animation.clips??[])if(active.has(clip.id))collect(clip);
  for(const d of rig.parameterDrivers??[])channels.add(d.target);
  for(const id of pendulumOutputIds(rig.pendulums))channels.add(id);
  return [...channels];
}

function select(model,requested,active){
  const channels=requested===undefined?active:requested;
  if(!Array.isArray(channels)||!channels.length||new Set(channels).size!==channels.length)
    throw bakeIssue('channels','需要非空且无重复的参数列表','选择要保留的参数，或检查时段内是否有活动参数轨');
  for(const id of channels){
    if(typeof id!=='string'||!Object.hasOwn(model.rig.parameters,id))
      throw bakeIssue('channels','找不到参数 '+id,'用 asset 工程 params 检查原生名称');
    if(model.rig.parameters[id].repeat)
      throw bakeIssue('channels',id+' 的循环参数跨界插值不能直接写成标准值曲线','请用 channels 指定其他通道，保留跨界参数的原生工程');
  }
  return channels;
}

export function eventOccurrences(model,from=0,to=model.animation.duration){
  // The transport copies each payload on every pass. Retain an index and only
  // expand the text budget of events that actually fire in this window.
  const source=model.animation,keys=[];
  const indexed=owner=>owner.events?.map(e=>({name:e.name,time:e.time,payload:keys.push(e)-1}));
  const clips=source.clips?.map(c=>({...c,events:indexed(c)}));
  // A second master pass would duplicate the next cycle's zero-time events.
  const animation={...source,loop:false,events:indexed(source),clips};
  return motionEventsBetween({animation},from,to,{includeStart:true}).map(({payload,...e})=>({...e,key:keys[payload]}));
}

function eventRows(model,from,to,losses){
  let bytes=0;
  return eventOccurrences(model,from,to).map(e=>{
    const name=eventText(e.key,losses,(e.clip??'主轴')+' ');
    bytes+=Buffer.byteLength(JSON.stringify(name));
    if(bytes>maxJson)throw bakeIssue('','循环事件文本超过回读上限','请缩短 from、to，或精简重复事件的文本');
    return {time:Math.max(0,Math.min(to-from,e.at-from)),name};
  });
}

export function bakePlan(model,options){
  const spec=options.bake===true?{}:options.bake;
  if(!spec||typeof spec!=='object'||Array.isArray(spec))
    throw bakeIssue('','bake 需要 true 或选项对象');
  const extra=Object.keys(spec).find(k=>!fields.includes(k));
  if(extra)throw bakeIssue(extra,'不识别的烘焙字段 '+extra,'可选 '+fields.join('、'));
  if(options.main||options.id!=null||options.ids!=null)
    throw bakeIssue('','混合烘焙不能同时指定 main、id 或 ids','保留 bake，或改用主轴直轨 main:true 或单一片段 id');
  const {from=0,to=model.animation.duration,fps=60,tolerance=.001,face=false}=spec;
  const end=model.animation.duration;
  if(!Number.isFinite(from)||from<0||from>=end)throw bakeIssue('from','from 需在 0 秒起、主轴 '+end+' 秒结束前');
  if(!Number.isFinite(to)||to<=from||to>end)throw bakeIssue('to','to 需大于 '+from+' 且不超过主轴 '+end+' 秒');
  if(!Number.isFinite(fps)||fps<=0||fps>240)throw bakeIssue('fps','fps 需大于 0 且不超过 240');
  if(!Number.isFinite(tolerance)||tolerance<=0)throw bakeIssue('tolerance','tolerance 需为正数，按原生参数单位');
  if(typeof face!=='boolean')throw bakeIssue('face','face 必须为布尔值');
  const losses=[],active=animatedChannels(model,from,to,losses);
  const channels=select(model,spec.channels,active);
  const maxSamples=Math.min(maxFrames,Math.floor(maxValues/channels.length));
  const events=eventRows(model,from,to,losses);
  const loop=from===0&&to===model.animation.duration&&model.animation.loop!==false;
  return {from,to,channels,fps,tolerance,face,loop,events,losses,maxSamples,protectChanges:true};
}

// Resolve aliases with the same gain and offset as the reader. A shared blink
// becomes two identical final eye curves, never a second copy of the Model effect.
export function bakeMapping(model,plan,map={}){
  const names=new Set(plan.channels),channels=Object.create(null);
  const parts=poseMap(model.rig),inverse=Object.create(null);
  if(!map||typeof map!=='object'||Array.isArray(map))
    throw Object.assign(Error('map 需要原生参数名到外部 ID 的对象'),{at:'asset.options.map'});
  for(const [name,id] of Object.entries(map)){
    if(!names.has(name)||typeof id!=='string'||!id.trim())
      throw Object.assign(Error('导出映射需要已选参数和外部 ID '+name),{at:'asset.options.map',hint:'用 asset 工程 params 查原生名'});
  }
  const parameters=model.rig.parameters;
  if(plan.face)for(const [id,[,,aliases]] of Object.entries(cubismParameters)){
    if(![id,...aliases].some(candidate=>channelId(parameters,candidate)))continue;
    const {name,gain,origin}=mapParameter(parameters,id,{});
    if(!names.has(name)||Object.hasOwn(map,name)||Object.values(parts).includes(name))continue;
    const item={id,gain,origin,mode:'override',target:'Parameter'};
    if(channels[name]){
      if(channels[name].id!=='ParamEyeLOpen'||id!=='ParamEyeROpen')
        throw bakeIssue('face',name+' 同时对应多个标准参数','请在 map 中明确指定导出的目标 ID');
      channels[name].partner=item;
    }else channels[name]=item;
  }
  for(const [external,name] of Object.entries(parts))if(names.has(name))inverse[external]=name;
  for(const name of names)if(!channels[name])inverse[map[name]??name]=name;
  return {channels,inverse};
}
