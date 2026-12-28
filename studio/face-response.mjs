import {channelId} from './parameter-id.mjs';

// Head angles are degrees. Gaze is signed. Blink and mouth channels use 0..1.
export const faceNames={
  yaw:['yaw','ParamAngleX'],pitch:['pitch','ParamAngleY'],roll:['roll','ParamAngleZ'],
  gazeX:['gazeX','gaze','ParamEyeBallX'],gazeY:['gazeY','ParamEyeBallY'],
  blink:['blink'],blinkL:['blinkL','ParamEyeLOpen'],blinkR:['blinkR','ParamEyeROpen'],
  mouth:['open','mouth','ParamMouthOpenY'],smile:['joy','smile','ParamMouthForm'],
  wide:['wide'],round:['round'],closed:['closed'],brow:['brow']
};
const bipolar=new Set(['yaw','pitch','roll','gazeX','gazeY','brow']);
const negative=new Set(['ParamAngleY','ParamAngleZ','ParamEyeBallY','ParamEyeLOpen','ParamEyeROpen']);
const clamp=(x,low=0,high=1)=>Math.min(high,Math.max(low,x));
export function faceMapping(parameters,explicit={}){
  const map={},seen=new Set();
  for(const [key,names] of Object.entries(faceNames)){
    const id=explicit[key]??names.map(name=>channelId(parameters,name)).find(Boolean);
    if(!id)continue;
    if(typeof id!=='string'||!Object.hasOwn(parameters,id)||seen.has(id))throw Error('面捕参数缺失或重复 '+id);
    map[key]=id;seen.add(id);
  }
  return map;
}

export function defaultRoute(parameters,source,target){
  const p=parameters[target],signed=bipolar.has(source);
  const reverse=negative.has(p.channel??target);
  const [low,high]=reverse?[p.max,p.min]:[p.min,p.max];
  const neutral=p.default??clamp(0,p.min,p.max);
  return {source,target,input:[signed?-1:0,1],
    output:signed?[low,neutral,high]:[reverse?low:neutral,high]};
}

// Keep v1 response semantics for imported mappings. A newly matched mouth can close
// even when the pose at rest is a partly open smile.
export function autoRoutes(parameters,map){
  const target=map.mouth;
  if(!target)return [];
  const p=parameters[target],route=defaultRoute(parameters,'mouth',target);
  if(p.min!==0||route.output[0]===0)return [];
  route.output[0]=0;
  return [route];
}

function checkRoute(parameters,link){
  const {source,target,input,output}=link??{};
  if(typeof source!=='string'||!Object.hasOwn(faceNames,source)||typeof target!=='string'||!Object.hasOwn(parameters,target))
    throw Error('联动通道或目标不存在');
  const {min,max}=parameters[target],signed=bipolar.has(source);
  if(!Array.isArray(input)||input.length!==2||!input.every(Number.isFinite)||
      !(input[0]<input[1])||input[1]>1||
      (signed?input[0]<-1||input[0]>=0||input[1]<=0:input[0]<0))
    throw Error('输入范围应递增，双向输入须跨过零点');
  if(!Array.isArray(output)||output.length!==(signed?3:2)||
      !output.every(v=>Number.isFinite(v)&&v>=min&&v<=max))
    throw Error(target+' 的输出须在 '+min+' 至 '+max+' 之间');
  return {source,target,input:[...input],output:[...output]};
}

export function faceRoutes(parameters,map,links=[]){
  const routes=new Map(),custom=new Set();
  for(const [source,target] of Object.entries(map)){
    if(target)routes.set(target,defaultRoute(parameters,source,target));
  }
  if(!Array.isArray(links)||links.length>Object.keys(parameters).length)throw Error('联动列表无效');
  for(const link of links){
    const route=checkRoute(parameters,link),{source,target}=route;
    if(custom.has(target)||routes.has(target)&&routes.get(target).source!==source)
      throw Error('面捕参数重复 '+target);
    custom.add(target);routes.set(target,route);
  }
  const groups=new Map();
  for(const route of routes.values()){
    if(!groups.has(route.source))groups.set(route.source,[]);
    groups.get(route.source).push(route);
  }
  return groups;
}

export function routeValue({input:[a,b],output:out},value){
  if(value<=a)return out[0];
  if(value>=b)return out.at(-1);
  if(out.length===2)return out[0]+(out[1]-out[0])*(value-a)/(b-a);
  return out[1]+(value<0?(out[0]-out[1])*value/a:(out[2]-out[1])*value/b);
}
