import {externalId} from './interop-spine-tracks.mjs';

const textureFields=['path','x','y','rotation','scaleX','scaleY','width','height','color'];
const defined=(v,k)=>Object.hasOwn(v,k);
function regionData(r) {return Object.fromEntries(textureFields.filter(k=>defined(r,k)).map(k=>[k,r[k]]));}
export function readSlots(data,index,bones,options,losses) {
  const skins=data.skins??[],skin=skins.find(s=>s.name===(options.skin??'default'));
  if(skins.length && !skin)throw Error('请指定存在的 Spine 皮肤');
  for(const other of skins)if(other!==skin)losses.push('未选用皮肤 '+other.name);
  if(skin?.bones?.length || skin?.constraints?.length)losses.push('皮肤专属骨骼/约束启用条件未映射');
  const commands=[],native=[],regions=[],claimed=new Set();
  for(const slot of data.slots??[]) {
    if(!bones.has(slot.bone)){losses.push('槽位骨骼未导入 '+slot.name);continue;}
    const mapped=new Map(),localRegions=[],localCommands=[];
    for(const [key,r] of Object.entries(skin?.attachments?.[slot.name]??{})) {
      if((r.type??'region')!=='region'){losses.push(slot.name+'/'+key+' '+r.type+' 附件未映射');continue;}
      const target=options.attachments?.[slot.name]?.[key]??(index.has(key)?key:null);
      if(!target || !index.has(target)){losses.push(slot.name+'/'+key+' 缺少已对齐的 SVG 对象映射');continue;}
      if(claimed.has(target) || [...mapped.values()].includes(target))throw Error('一个 SVG 对象被多项附件复用，请先复制 '+target);
      mapped.set(key,target);
      localRegions.push({target,slot:slot.name,key,bone:slot.bone,region:regionData(r)});
      localCommands.push({op:'skin.set',value:{id:externalId('SpineSkin',slot.name,key),target,weights:{[slot.bone]:1}}});
    }
    if(!mapped.size)continue;
    if(slot.attachment!=null && !mapped.has(slot.attachment)){losses.push(slot.name+' 的设置姿态附件缺失，槽位未绑定');continue;}
    for(const target of mapped.values())claimed.add(target);
    regions.push(...localRegions);commands.push(...localCommands);
    let empty=null;
    const timelines=Object.values(data.animations??{}).map(a=>a.slots?.[slot.name]?.attachment??[]);
    if(slot.attachment==null || timelines.some(keys=>keys.some(k=>k.name==null))) {
      empty=externalId('SpineEmpty',slot.name);
      if(mapped.has(empty) || index.has(empty))throw Error('空附件 ID 冲突 '+empty);
      commands.push({op:'create',id:empty,tag:'g'});
      mapped.set(empty,empty);
    }
    if(slot.dark || (slot.color && slot.color!=='ffffffff') || (slot.blend && slot.blend!=='normal'))losses.push(slot.name+' 的槽位染色或混合模式未映射');
    const active=slot.attachment??empty;
    const record={id:slot.name,choices:Object.fromEntries(mapped),active};
    native.push({record,empty,slot});
  }
  return {commands,native,regions};
}
export function readSlotTracks(clipName,animation,native,tracks,limits,losses) {
  for(const [id,timelines] of Object.entries(animation.slots??{})) {
    const entry=native.find(s=>s.record.id===id);
    for(const type of Object.keys(timelines))if(type!=='attachment')losses.push(clipName+'/'+id+'/'+type+' 槽位轨道未映射');
    const keys=timelines.attachment;
    if(!keys?.length)continue;
    if(!entry){losses.push(clipName+'/'+id+' 槽位轨道缺少已映射附件');continue;}
    const slots=Object.keys(entry.record.choices);
    const track=keys.map(k=>[k.time??0,slots.indexOf(k.name??entry.empty),'step']);
    if(track.some(([t,v],i)=>!Number.isFinite(t)||t<0||v<0||(i&&t<=track[i-1][0]))) {
      losses.push(clipName+'/'+id+' 缺少附件或时间无效，略过整条附件轨道');continue;
    }
    const parameter=externalId('SpineSlot',id),initial=slots.indexOf(entry.record.active);
    if(track[0][0]>0)track.unshift([0,initial,'step']);
    limits.set(parameter,{min:0,max:Math.max(1,slots.length-1),label:id+' 附件',initial});
    Object.assign(entry.record,{parameter,stops:slots.map((choice,at)=>({at,choice}))});
    tracks[parameter]=track;
  }
}
function rigidBone(rig,target) {
  const s=rig.skins?.find(s=>s.target===target);
  if(!s || s.vertexWeights)return null;
  const weights=Object.entries(s.weights??{}).filter(([,w])=>w>0);
  return weights.length===1?weights[0][0]:null;
}
export function writeSlots(rig,metadata,options,losses) {
  const slots=[],attachments=new Map(),supported=new Map();
  for(const slot of rig.slots??[]) {
    const byChoice=new Map();let bone=null,ok=true;
    const empty=metadata?.empty?.find(e=>e.slot===slot.id)?.choice;
    for(const [key,target] of Object.entries(slot.choices)) {
      if(key===empty)continue;
      const b=rigidBone(rig,target),prior=metadata?.regions?.find(r=>r.target===target);
      const region=options.regions?.[target]??prior?.region;
      if(!b || (bone!==null && b!==bone) || !region || !(region.width>0 && region.height>0)) {
        losses.push(slot.id+'/'+key+' 需要同一刚性骨骼与外部图集尺寸映射');ok=false;break;
      }
      bone=b;byChoice.set(key,regionData(region));
    }
    if(!ok || !bone)continue;
    const out={name:slot.id,bone};
    if(slot.active!==empty)out.attachment=slot.active;
    slots.push(out);attachments.set(slot.id,Object.fromEntries(byChoice));supported.set(slot.id,{slot,empty});
  }
  return {slots,skins:slots.length?[{name:'default',attachments:Object.fromEntries(attachments)}]:[],supported};
}
export function writeSlotTracks(supported,tracks,consumed,losses) {
  const out=new Map();
  for(const [id,{slot,empty}] of supported) {
    const keys=tracks[slot.parameter];if(!keys)continue;
    if(keys.some((k,i)=>i<keys.length-1 && k[2]!=='step' && keys[i+1][1]!==k[1])) {
      losses.push(id+' 连续附件阈值需先转换成离散换装时间');continue;
    }
    const attachment=keys.map(([time,v])=>{
      const choice=slot.stops.filter(s=>s.at<=v).at(-1)?.choice??slot.active;
      return {time,name:choice===empty?null:choice};
    });
    out.set(id,{attachment});consumed.add(slot.parameter);
  }
  return Object.fromEntries(out);
}
