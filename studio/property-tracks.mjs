import {setValue,listSplice} from './change-data.mjs';
import {sampleTrack} from './value-curve.mjs';
import {timelineOwner} from './motion-owner.mjs';
import {layerPlacement} from './motion-runtime.mjs';
import {boneChannels,affineDefaults,checkAffineChannels} from './skeleton-transform.mjs';

export const propertyChannels={bone:[...boneChannels,'scale'],slot:['attachment'],order:['sequence']};
const collections={bone:'bones',slot:'slots',order:'orders'};
const scale=c=>['scale','scaleX','scaleY'].includes(c);
const rest=(b,c)=>c==='scale'?1:b[c]??affineDefaults[c];
const slope=x=>Math.tan(x*Math.PI/180),angle=x=>Math.atan(x)*180/Math.PI;
const curve=c=>c===undefined||['linear','step','smooth'].includes(c)||Array.isArray(c)&&c.length===4&&c.every(x=>Number.isFinite(x)&&x>=0&&x<=1);
const lookup=(m,r)=>(m.rig[collections[r.kind]]??[]).find(o=>o.id===r.target);
const identity=r=>JSON.stringify([r.kind,r.target,r.channel]);
const empty=()=>({bones:Object.create(null),slots:Object.create(null),orders:Object.create(null)});

function validateRecord(m,r,duration) {
  if(!r||typeof r.id!=='string'||!r.id.trim()||!Object.hasOwn(propertyChannels,r.kind)||!propertyChannels[r.kind].includes(r.channel))throw Error('属性轨道种类或通道无效');
  const target=lookup(m,r);
  if(!target||!Array.isArray(r.keys)||!r.keys.length)throw Error('属性轨道需要已存在的目标和关键帧');
  if(['scaleX','scaleY','shear'].includes(r.channel)&&(m.rig.constraints??[]).some(c=>c.type==='ik'&&c.bones.length===2&&c.bones[0]===r.target))throw Error('双骨 IK 首骨的直接缩放请使用等比 scale，以保留可解空间');
  let previous=-Infinity;
  for(const k of r.keys){
    if(!Array.isArray(k)||k.length<2||k.length>3||!Number.isFinite(k[0])||k[0]<=previous||k[0]<0||k[0]>duration)throw Error('属性帧时间超界或没有严格递增');
    const [,v,ease]=k;previous=k[0];
    if(r.kind==='bone'){
      if(!Number.isFinite(v)||!curve(ease))throw Error('骨骼数值帧或插值无效');
      if(scale(r.channel)&&v*rest(target,r.channel)<=0||r.channel==='shear'&&Math.abs(v)>=90)throw Error('骨骼属性键越过奇异坐标系');
      if(scale(r.channel)){
        const probe={...target,drivers:{...target.drivers}},names=r.channel==='scale'?['scaleX','scaleY']:[r.channel];
        for(const name of names){
          const ratio=r.channel==='scale'?v:v/rest(target,name);
          probe[name]=rest(target,name)*ratio;
          if(probe.drivers[name])probe.drivers[name]=probe.drivers[name].map(d=>({...d,gain:d.gain*ratio}));
        }
        checkAffineChannels(probe,m.rig.parameters);
      }
    }else{
      if(ease!==undefined&&ease!=='step')throw Error('附件与绘序使用保持插值');
      if(r.kind==='slot'&&v!==null&&(typeof v!=='string'||!Object.hasOwn(target.choices,v)))throw Error('附件键引用不存在的插槽选项');
      if(r.kind==='order'&&v!==null&&(!Array.isArray(v)||v.length!==target.targets.length||new Set(v).size!==v.length||!v.every(id=>target.targets.includes(id))))throw Error('绘序键应为该规则所有对象的排列，或 null 恢复源顺序');
    }
  }
}
export function validateProperties(model) {
  for(const owner of [model.animation,...model.animation.clips??[]]){
    const rows=owner.propertyTracks??[];
    if(!Array.isArray(rows))throw Error('属性轨道应为数组');
    for(const r of rows)validateRecord(model,r,owner.duration);
    if(new Set(rows.map(r=>r.id)).size!==rows.length||new Set(rows.map(identity)).size!==rows.length)throw Error('同一时间轴不可重复记录同一属性或 ID');
  }
}
export function planProperty(model,cmd) {
  const {owner,path}=timelineOwner(model,cmd.clip),list=owner.propertyTracks??[],p=[...path,'propertyTracks'];
  const i=list.findIndex(r=>r.id===cmd.id),old=list[i];
  if(cmd.op==='property-remove'){
    if(!old)throw Error('属性轨道不存在');return [listSplice(model,p,i,1)];
  }
  let r;
  if(cmd.op==='property-key'){
    if(!old)throw Error('请先建立属性轨道');
    const keys=old.keys.filter(k=>k[0]!==cmd.time);
    if(cmd.remove===true){if(keys.length===old.keys.length)throw Error('该时刻没有属性帧');}
    else keys.push(cmd.curve===undefined?[cmd.time,cmd.value]:[cmd.time,cmd.value,cmd.curve]);
    r={...old,keys:keys.sort((a,b)=>a[0]-b[0])};
  }else r={...old,...cmd.value,id:cmd.id};
  validateRecord(model,r,owner.duration);
  return [owner.propertyTracks?listSplice(model,p,i<0?list.length:i,i<0?0:1,[r]):setValue(model,p,[r])];
}

// Numeric keys address authored bone locals. A scale layer mixes ratios, shear adds tangent coefficients.
// Discrete values begin at the first authored key; later layers win once their effective weight reaches half.
function accumulate(m,result,rows,t,weight=1,mode='override') {
  for(const r of rows){
    if(t<r.keys[0][0]||weight<=0)continue;
    if(r.kind!=='bone'){
      if(weight>=.5)result[collections[r.kind]][r.target]=r.keys.findLast(k=>k[0]<=t)[1];
      continue;
    }
    const c=r.channel,b=lookup(m,r),ref=rest(b,c),out=result.bones[r.target]??=Object.create(null),a=out[c]??ref,v=sampleTrack(r.keys,t,'linear');
    if(mode==='override')out[c]=a+weight*(v-a);
    else if(scale(c))out[c]=a*(1+weight*(v/ref-1));
    else if(c==='shear')out[c]=angle(slope(a)+weight*(slope(v)-slope(ref)));
    else out[c]=a+weight*(v-ref);
  }
}
export function propertySampler(model){
  const a=model.animation,clips=new Map((a.clips??[]).filter(c=>c.propertyTracks?.length).map(c=>[c.id,c]));
  return seconds=>{
    const result=empty();
    if(!Number.isFinite(seconds))return result;
    const t=Math.max(0,Math.min(a.duration,seconds));
    accumulate(model,result,a.propertyTracks??[],t);
    for(const layer of a.layers??[]){
      const clip=clips.get(layer.clip);if(!clip)continue;
      const p=layerPlacement(layer,clip,t,a.duration);if(p)accumulate(model,result,clip.propertyTracks,p.local,p.weight,layer.mode);
    }
    return result;
  };
}

export function propertiesAt(model,seconds){
  if(!Number.isFinite(seconds)||seconds<0||seconds>model.animation.duration)throw Error('请指定主轴范围内的秒数');
  return propertySampler(model)(seconds);
}

export function keyedBoneLocal(channel,base,keyed,bone){
  if(!keyed)return base;
  const value=keyed[channel],ref=rest(bone,channel);
  if(channel==='scaleX'||channel==='scaleY')return base*(value===undefined?1:value/ref)*(keyed.scale??1);
  if(value===undefined)return base;
  return channel==='shear'?angle(slope(base)+slope(value)-slope(ref)):base+value-ref;
}
