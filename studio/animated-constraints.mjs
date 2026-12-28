import {mixChannel,mappingWeights} from './channel-mapping.mjs';
import {physicsDefaults,physicsChannels,activePhysicsChannels,clampPhysics} from './bone-physics.mjs';
import {followChannels} from './skeleton-follow.mjs';

const followAxes=new Map(Object.entries(followChannels).map(([axis,key])=>[key,axis]));
const common=['mix'];
export const ikSwitches=['stretch','compress','uniform','preserveVolume'];
export const heldConstraint=k=>k==='bend'||k==='reset'||ikSwitches.includes(k);
const ik=['targetX','targetY','stretch','uniform','preserveVolume'];
const single=[...ik,'compress'],double=[...ik,'bend','softness'];
const path=['position','spacing','angleOffset','translateMix','translateMixY','rotateMix'];
export const constraintChannels=[...common,...double,'compress',...path,...mappingWeights,...followAxes.keys(),...physicsChannels];
export function channelsFor(c){
  if(c?.type==='copy'&&c.mixes)return [...common,...followAxes.keys()];
  if(c?.type==='copy'&&c.mappings)return [...common,...c.mappings.map(m=>mixChannel(m.to))];
  if(c?.type==='physics')return [...common,...activePhysicsChannels(c)];
  if(c?.type==='pin')return [...common,'targetX','targetY'];
  if(c?.type==='path')return [...common,...path];
  if(c?.type==='ik')return [...common,...(c.bones.length===2?double:single)];
  return common;
}
export function constraintRest(c,key){
  if(c.type==='path'&&key==='translateMixY')return c.translateMixY??c.translateMix??1;
  if(ikSwitches.includes(key))return Number(c[key]??false);
  if(c.type==='copy'&&followAxes.has(key))return c.mixes?.[followAxes.get(key)]??0;
  if(c.type==='copy'&&mappingWeights.includes(key))return c.mappings?.find(m=>mixChannel(m.to)===key)?.mix??1;
  if(c.type==='physics'&&Object.hasOwn(physicsDefaults,key))return c[key]??physicsDefaults[key];
  if(key==='targetX'||key==='targetY')return c.target?.[key==='targetX'?0:1]??0;
  return c[key]??(['mix','bend','translateMix','rotateMix'].includes(key)?1:0);
}
export function limitConstraint(channel,v){
  if(Object.hasOwn(physicsDefaults,channel))return clampPhysics(channel,v);
  if(channel==='softness')return Math.max(0,v);
  return mappingWeights.includes(channel)||['mix','translateMix','translateMixY','rotateMix'].includes(channel)?Math.max(0,Math.min(1,v)):v;
}
export function applyConstraintKeys(c,keys){
  if(!keys)return c;
  const {targetX,targetY,...fields}=keys;
  if(c.type==='ik')for(const key of ikSwitches)if(fields[key]!==undefined)fields[key]=!!fields[key];
  if(targetX!==undefined||targetY!==undefined)fields.target=[targetX??c.target?.[0]??0,targetY??c.target?.[1]??0];
  return {...c,...fields};
}
