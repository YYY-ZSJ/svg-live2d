import {sampleTrack,curveValid} from './value-curve.mjs';
import {parameterDelta} from './parameter-cycle.mjs';

const time=x=>Number.isFinite(x)&&x>=0;
export function sineFade(elapsed,duration){
  return !duration||elapsed>=duration?1:(1-Math.cos(Math.PI*Math.max(0,elapsed)/duration))/2;
}

function validateEffect(keys,duration){
  let last=-1;
  if(!Array.isArray(keys)||!keys.length)throw Error('参数关联曲线缺少关键帧');
  for(const k of keys){
    if(!Array.isArray(k)||!time(k[0])||k[0]<=last||k[0]>duration||!Number.isFinite(k[1])||!curveValid(k[2]))
      throw Error('参数关联曲线关键帧无效');
    last=k[0];
  }
}

function checkRule(r,name){
  if(!['override','add','multiply'].includes(r.mode)||!Number.isFinite(r.origin)||!Number.isFinite(r.gain)||r.gain===0)
    throw Error('通道混合方式或换算参数无效 '+name);
  for(const v of [r.fadeIn,r.fadeOut])if(v!==undefined&&!time(v))throw Error('通道淡变时长无效 '+name);
}

export function checkChannelMix(clip){
  const mix=clip.mix;if(!mix)return;
  if(!time(mix.fadeIn)||!time(mix.fadeOut)||typeof mix.loop!=='boolean'||!mix.channels||typeof mix.channels!=='object')
    throw Error('片段混合设置无效');
  for(const [name,r] of Object.entries(mix.channels)){
    checkRule(r,name);
    if(r.partner){checkRule(r.partner,name);validateEffect(r.partner.keys,clip.duration);}
    if(r.effect&&!Object.hasOwn(mix.effects??{},r.effect))throw Error('找不到参数关联曲线 '+r.effect);
  }
  for(const keys of Object.values(mix.effects??{}))validateEffect(keys,clip.duration);
}

// Model effects operate in the original parameter space, before the channel fade.
export function applyModelEffect(rule,value,effect,amount){
  return effect==='EyeBlink'?rule.origin+(value-rule.origin)*amount:value+amount*rule.gain;
}

// A shared Studio slider can represent two different external IDs. Group
// membership follows the ID, even when the editor exchanges the two tracks.
export function channelEffect(mix,channel,member=channel){
  const effect=channel.effect;
  if(!effect||member.fromEffect)return;
  const ids=mix.asset?.groups?.[effect];
  if(!channel.partner||!Array.isArray(ids)||ids.includes(member.id))return effect;
}

// Per-channel fades are evaluated before the common layer weight, including overlapping intervals.
function mixOne(clip,layer,rule,value,base,rest,effect,param){
  const {mix}=clip,timing=layer.timing;
  const age=timing?.age??layer.local,left=timing?.left??(clip.duration-layer.local);
  const fin=rule.fadeIn??timing?.fadeIn??mix.fadeIn,fout=rule.fadeOut??timing?.fadeOut??mix.fadeOut;
  const weight=(timing?.weight??layer.weight)*sineFade(age,fin)*sineFade(left,fout);
  if(effect)value=applyModelEffect(rule,value,effect,sampleTrack(mix.effects[effect],layer.local));
  if(rule.mode==='multiply')return base+(base-rule.origin)*(value-1)*weight;
  if(rule.mode==='add')return base+weight*value;
  return base+weight*parameterDelta(param,value,layer.mode==='add'?rest:base);
}

export function mixedChannel(clip,layer,rule,value,base,rest,param){
  const primary=mixOne(clip,layer,rule,value,base,rest,channelEffect(clip.mix,rule),param);
  if(!rule.partner)return primary;
  const other=sampleTrack(rule.partner.keys,layer.local);
  const effect=channelEffect(clip.mix,rule,rule.partner);
  return (primary+mixOne(clip,layer,rule.partner,other,base,rest,effect,param))/2;
}
