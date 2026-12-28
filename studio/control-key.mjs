import {bindSliders} from './animation-slider.mjs';
import {activeLayers,sampleMotion} from './motion-runtime.mjs';
import {propertiesAt,rest} from './property-sampler.mjs';
import {driverValue} from './skeleton.mjs';
import {pendulumOutputIds} from './pendulum-planar.mjs';
import {authoredKey} from './value-curve.mjs';
import {near} from './motion-key-shift.mjs';

function checkLayers(model,time,conflict){
  const live=model.rig.sliders?.length?bindSliders(model)(sampleMotion(model,time),{animation:true,time}).live:[];
  for(const layer of activeLayers(model.animation,time,live)){
    if(!layer.weight)continue;
    const clip=model.animation.clips.find(c=>c.id===layer.clip);
    if(conflict(clip,layer.local))throw Error('片段 '+clip.id+' 正在控制此通道，请在片段内编辑对应的键');
  }
}

// Readers store external time stamps as float32. When an editor stops on a
// displayed key, move up to its first playable instant, without rounding playback.
export function keyPreviewTime(model,t,owner=model.animation){
  const f=Math.fround(t);
  if(!(f>t)||!owner)return t;
  const at=keys=>keys.some(k=>k[0]===t);
  if(owner.propertyTracks?.some(r=>r.timePrecision==='float32'&&at(r.keys))||
    Object.entries(owner.tracks??{}).some(([id,keys])=>model.rig.parameters[id]?.timePrecision==='float32'&&at(keys)))
    return Math.min(owner.duration,f);
  return t;
}

// Insert or update a numeric main-timeline key without changing the outgoing curve.
export function propertyKey(model,kind,target,channel,time,value){
  const matches=r=>r.kind===kind&&r.target===target&&r.channel===channel;
  checkLayers(model,time,(clip,t)=>clip.propertyTracks?.some(r=>matches(r)&&r.keys[0][0]<=t));
  const rows=model.animation.propertyTracks??[],row=rows.find(matches);
  if(row){
    const k=row.timePrecision?authoredKey(row.keys,time,row.timePrecision):row.keys.find(([t])=>near(t,time));
    return {op:'property-key',id:row.id,time:k?.[0]??time,value,curve:k?.[2]};
  }
  let id=[kind,target,channel].join('-');
  while(rows.some(r=>r.id===id))id+='-';
  return {op:'property-set',id,value:{kind,target,channel,keys:[[time,value]]}};
}

export function controlKey(model,{parameter,bone,channel},time,value){
  const {rig,animation}=model;
  if(parameter){
    const driven=rig.parameterDrivers?.some(d=>d.target===parameter)||pendulumOutputIds(rig.pendulums).includes(parameter)
      ||rig.sliders?.some(s=>animation.clips?.some(c=>c.id===s.clip&&c.tracks[parameter]));
    if(driven)throw Error('该参数由其他驱动输出，请对上游控制值打键 '+parameter);
    checkLayers(model,time,clip=>clip.tracks[parameter]);
    const old=animation.tracks[parameter]?.find(([t])=>near(t,time));
    return {op:'motion-key',name:parameter,time:old?.[0]??time,value};
  }
  const b=rig.bones?.find(r=>r.id===bone);
  if(!b)throw Error('请选择控制骨');
  const ref=rest(b,channel),pose=sampleMotion(model,time);
  const driven=driverValue(b.drivers?.[channel],pose,rig.parameters);
  let key=value-driven;
  if(channel==='scaleX'||channel==='scaleY'){
    const factor=propertiesAt(model,time).bones[bone]?.scale??1;
    key=value*ref/((ref+driven)*factor);
  }else if(channel==='shear'){
    const slope=x=>Math.tan(x*Math.PI/180);
    key=Math.atan(slope(value)-slope(ref+driven)+slope(ref))*180/Math.PI;
  }
  return propertyKey(model,'bone',bone,channel,time,key);
}
