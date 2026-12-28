import {faceMapping,faceNames,faceRoutes} from './face-response.mjs';

const basic='svg-live2d.stream/v1',multi='svg-live2d.stream/v2';
export const maxProfileBytes=64*1024;

export function streamSettings(parameters,{map,links=[],mirror=true,smoothMs=55,gain=1}){
  const targets=Object.fromEntries(Object.keys(faceNames).map(k=>[k,map[k]??'']));
  return checkedSettings(parameters,{format:links.length?multi:basic,map:targets,mirror,smoothMs,gain,
    ...(links.length?{links}:{})});
}

export function checkedSettings(parameters,data){
  const {format,map,mirror,gain,smoothMs}=data??{};
  const names=Object.keys(faceNames);
  if(![basic,multi].includes(format)||typeof mirror!=='boolean'||!map||
    Object.keys(map).length!==names.length||names.some(key=>typeof map[key]!=='string')||
    (format===multi?!Array.isArray(data.links):'links' in data))throw Error('直播设置格式或通道不符');
  if(!Number.isFinite(gain)||gain<0||gain>3||Math.round(gain*20)/20!==gain||
    !Number.isFinite(smoothMs)||smoothMs<0||smoothMs>250||smoothMs%5!==0)
    throw Error('音量增益或平滑时间超出范围');
  const routes=faceRoutes(parameters,faceMapping(parameters,map),data.links);
  const result={format,map:{...map},mirror,smoothMs,gain};
  if(format===multi)result.links=data.links.map(({source,target})=>routes.get(source).find(r=>r.target===target));
  if(new TextEncoder().encode(JSON.stringify(result)).length>maxProfileBytes)throw Error('设置文件超过 64 KB');
  return result;
}
