import {authoredKey,clockTime} from './value-curve.mjs';
import {topologyId} from './deform-track.mjs';
import {activeLayers} from './motion-layers.mjs';

function surrounding(row,time){
  const {keys,timePrecision}=row,key=authoredKey(keys,time,timePrecision);
  const index=key?keys.indexOf(key):keys.findIndex(k=>k[0]>time);
  const prior=keys[(index<0?keys.length:index)-1],next=index<0?null:keys[index+(key?1:0)];
  const info={track:row.id,keys:keys.length,prev:prior?.[0],key:key?.[0],next:next?.[0]};
  if(key&&timePrecision)info.clock=clockTime(key[0],timePrecision);
  return {info,key};
}

export function deformKeys({animation},skin,at,view){
  const find=owner=>owner.propertyTracks?.find(t=>t.kind==='deform'&&t.target===skin.id);
  const row=find(animation),main=row&&surrounding(row,at);
  const hits=[],live=view?.context?.live??[];
  for(const layer of activeLayers(animation,at,live)){
    const {clip,local,weight,mode}=layer;
    if(weight<=0)continue;
    const track=find(animation.clips.find(c=>c.id===clip));
    if(!track||local<clockTime(track.keys[0][0],track.timePrecision))continue;
    const slider=live.includes(layer);
    const {info,key}=surrounding(track,local);
    hits.push({key,info:{clip,local,weight,mode,...slider&&{slider},...info}});
  }
  if(!main&&!hits.length)return;
  const info={...main?.info};
  if(hits.length){
    info.active=hits.slice(-3).reverse().map(h=>h.info);
    if(hits.length>3)info.sources=hits.length;
  }
  return {info,main,hits};
}

function direct(model,sources,{deform,from=0,to=model.animation.duration}){
  const {at,key:choice}=deform;
  if(deform.clip!==undefined)throw Error('weights.deform.key 修改已有键，不能另给新建片段名 clip');
  if(![from,to].every(Number.isFinite)||from<0||to<=from||to>model.animation.duration||at<from||at>to)
    throw Error('weights.from 和 to 需要包含修形时刻的主轴内递增秒数');
  const clip=choice===true?undefined:choice;
  const matches=sources?.hits.filter(h=>h.info.clip===clip)??[];
  if(clip&&!matches.length)throw Error('片段 '+clip+' 在 '+at+' 秒没有作用于 '+deform.id+' 的活动修形轨');
  if(matches.some(h=>h.info.local!==matches[0].info.local))
    throw Error('片段 '+clip+' 同时处于多个局部时刻，需换到只有一个时刻生效的位置或选用独立增量层');
  const {info,key}=(clip?matches[0]:sources?.main)??{};
  if(!key){
    const near=[info?.prev,info?.next].filter(t=>t!==undefined).join('、');
    const name=clip?clip+' 局部 '+info.local:'主轴 '+at;
    throw Object.assign(Error(name+' 秒没有 Deform 键'),{at:'weights.deform.at',
      hint:(near?'相邻键 '+near+' 秒。':'')+(clip?'请核对片段局部时间':'去掉 key 可添加独立增量层')});
  }
  // Main keys change adjacent interpolation. A shared clip can be sampled
  // many times, including by a slider whose clock is driven by the pose.
  const prior=info.prev??0,next=info.next??model.animation.duration;
  const left=info.clock===undefined?prior:Math.min(prior,Math.fround(prior));
  const right=info.clock===undefined?next:Math.max(next,Math.fround(next));
  const span=clip?[from,to]:[left,Math.min(model.animation.duration,right)];
  const commands=value=>[{op:'property-key',...clip&&{clip},id:info.track,time:key[0],value,curve:key[2]}];
  return {span,commands,base:key[1],key:info.key,clock:info.clock,track:info.track,...clip&&{clip,shared:true}};
}

export function deformEdit(model,skin,{deform,from,to,fps=30},view){
  const sources=deformKeys(model,skin,deform.at,view);
  const override=sources?.hits.findLast(h=>h.info.slider&&h.info.mode==='override'&&h.info.weight===1)?.info;
  if(override&&override.clip!==deform.key)throw Object.assign(
    Error('滑块片段 '+override.clip+' 在局部 '+override.local+' 秒覆盖此前的修形'),{
      at:'weights.deform.key',hint:'用 weights 查局部键。key 填 '+override.clip+' 可改已有键，影响所有复用时刻'});
  if(deform.key)return direct(model,sources,{deform,from,to});
  const {animation}=model,{at}=deform;
  from??=Math.max(0,at-1/fps);
  to??=Math.min(animation.duration,at+1/fps);
  if(![from,to].every(Number.isFinite)||from<0||from>=to||to>animation.duration||at<from||at>to||
      at===from&&from>0||at===to&&to<animation.duration)
    throw Error('weights.from 和 to 需在主轴内，且包含修形时刻。仅主轴首尾可把峰值放在区间端点');
  const ids=new Set([...animation.clips??[],...animation.layers??[]].map(r=>r.id));
  let i=1;
  while(ids.has('retouch'+i))i++;
  const clip=deform.clip??'retouch'+i;
  if(ids.has(clip))throw Error('修形片段或层已存在 '+clip+'，请改用新名称');
  const duration=to-from,fadeIn=at-from,fadeOut=to-at;
  const layer={op:'motion-layer',id:clip,clip,start:from,end:to,mode:'add',fadeCurve:'sine',fadeIn,
    fadeOut:fadeIn+fadeOut>duration?Math.max(0,duration-fadeIn-duration*Number.EPSILON):fadeOut};
  const row={id:'retouch',kind:'deform',target:skin.id,channel:'offsets',topology:topologyId(skin)};
  function commands(value){
    const propertyTracks=[{...row,keys:[[0,value]]}];
    return [{op:'motion-clip',id:clip,duration,propertyTracks},layer];
  }
  return {span:[from,to],clip,commands};
}
