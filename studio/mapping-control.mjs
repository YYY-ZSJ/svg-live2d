import {unit} from './geometry.mjs';
import {boneWorld,relativeBone} from './skeleton-transform.mjs';
import {controlKey} from './control-key.mjs';

// Keep the other world channels unchanged. Under an oblique parent, one world
// translation can require two local keys and a rotation can also change stretch.
export function mappingKeys(model,control,channel,t,value){
  const {from:bone,source,input}=control;
  const key=(channel,v)=>controlKey(model,{bone,channel},t,v);
  if(!source)return [key(channel,value)];
  const {local,parent,sign,parentSign}=source;
  const b=model.rig.bones.find(b=>b.id===bone);
  if(channel.startsWith('scale')&&input[channel]*value<=0)throw Error('控制骨缩放不允许跨过零点');
  if(channel==='shear'&&Math.abs(value)>=90)throw Error('控制骨剪切角需要在 ±90° 以内');
  const frame=boneWorld(unit,unit,{...input,[channel]:value});
  const next=relativeBone({...local,inherit:b.inherit},b.parent,parent,frame,sign,parentSign);
  if(channel==='x'||channel==='y')return [key('x',next.x),key('y',next.y)];
  return ['angle','scaleX','scaleY','shear']
    .filter(k=>k===channel||Math.abs(next[k]-local[k])>1e-9).map(k=>key(k,next[k]));
}
