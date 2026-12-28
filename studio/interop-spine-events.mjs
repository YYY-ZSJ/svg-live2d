import {externalId} from './interop-spine-tracks.mjs';

const types={int:n=>Number.isInteger(n)&&n>=-2147483648&&n<=2147483647,float:Number.isFinite,string:s=>typeof s==='string',
  audio:s=>typeof s==='string'&&s.length>0,volume:Number.isFinite,balance:Number.isFinite};
const numericText=['int','float','string'];
function fields(raw,allowed,where,losses) {
  const result={};
  if(!raw||typeof raw!=='object'||Array.isArray(raw)){if(raw!=null)losses.push(where+' 的载荷不是字段对象，保留名称和时间');return result;}
  for(const [k,v] of Object.entries(raw)){
    if(!allowed.includes(k)||!types[k](v))losses.push(where+' 未映射事件字段 '+k);
    else result[k]=v;
  }
  return result;
}

export function eventDefinitions(data,losses) {
  return new Map(Object.entries(data.events??{}).map(([name,raw])=>{
    const where='事件定义 '+name,def=fields(raw,Object.keys(types),where,losses);
    if(!def.audio)for(const k of ['volume','balance'])if(k in def){delete def[k];losses.push(where+' 缺少音频路径，略过 '+k);}
    return [name,def];
  }));
}

export function eventPayload(def,values,where,losses){
  const payload={int:def.int??0,float:def.float??0,string:def.string??''};
  // Spine 4.2 uses 1 and 0 for omitted audio key values even when the setup event overrides them.
  if(def.audio)Object.assign(payload,{audio:def.audio,volume:1,balance:0});
  return Object.assign(payload,fields(values,def.audio?[...numericText,'volume','balance']:numericText,where,losses));
}

export function readEventKeys(label,keys=[],definitions,losses) {
  return keys.flatMap(({name,time=0,...values},i)=>{
    const def=definitions.get(name),where=label+'/'+name+' #'+i;
    if(!def){losses.push(where+' 缺少事件定义，略过此键');return [];}
    if(!Number.isFinite(time)||time<0)throw Error(where+' 事件时间无效');
    const payload=eventPayload(def,values,where,losses);
    return [{id:externalId('SpineEvent',String(i),name),name,time,payload}];
  });
}

export function writeEventKeys(label,events,definitions,losses) {
  let first,regenerated=0;
  const keys=(events??[]).map((event,i)=>{
    const where=label+'/'+event.id,values=fields(event.payload,Object.keys(types),where,losses);
    let def=definitions.get(event.name);
    if(!def){def=values.audio?{audio:values.audio}:{};definitions.set(event.name,def);}
    if(values.audio&&values.audio!==def.audio)losses.push(where+' 的逐键音频路径无法覆盖同名事件定义');
    if(def.audio&&!values.audio)losses.push(where+' 也将触发同名事件定义的声音 '+def.audio);
    const key={time:event.time,name:event.name};
    for(const k of numericText)if(k in values)key[k]=values[k];
    for(const k of ['volume','balance'])if(k in values){
      if(def.audio)key[k]=values[k];else losses.push(where+' 缺少同名音频定义，略过 '+k);
    }
    if(event.id!==externalId('SpineEvent',String(i),event.name)){first??=where;regenerated++;}
    return key;
  });
  if(regenerated===1)losses.push(first+' 的原生事件键 ID 在导回时重新生成');
  if(regenerated>1)losses.push(label+' 的 '+regenerated+' 个原生事件键 ID 在导回时重新生成，首个为 '+first);
  return keys;
}
