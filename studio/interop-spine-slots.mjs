import {sequenceKeys} from './interop-spine-sequence.mjs';
import {writeGeometry} from './interop-spine-geometry.mjs';
import {readSlotTint,writeSlotTint,readSlotTints} from './interop-spine-tint.mjs';
import {writeMesh} from './interop-spine-mesh.mjs';
import {bindOutfits,writeSkins} from './interop-spine-outfits.mjs';
import {regionData,slotParts} from './interop-spine-parts.mjs';
import {linkedMesh,detachedMaterial,writeLink} from './interop-spine-links.mjs';
import {externalId,forwardSteps} from './interop-spine-tracks.mjs';

export function readSlots(data,index,bones,options,losses,context) {
  const {layers}=context;
  bindOutfits(layers,bones,options,losses);
  const commands=[],links=[],native=[],regions=[],meshes=[],geometry=[],claimed=new Set();
  const mapped=new Set((data.slots??[]).map(s=>s.name));
  for(const {skin} of layers)for(const slot of Object.keys(skin.attachments??{}))
    if(!mapped.has(slot))losses.push(skin.name+'/'+slot+' 缺少对应槽位');
  for(const slot of data.slots??[]) {
    if(!bones.has(slot.bone)){losses.push('槽位骨骼未导入 '+slot.name);continue;}
    const parts=slotParts(layers,slot,index,context,losses);
    if(!parts.length)continue;
    const names=new Set(parts.map(p=>p.name));
    if(slot.attachment!=null&&!names.has(slot.attachment)){
      losses.push(slot.name+' 的设置姿态附件缺失，槽位未绑定');continue;
    }
    const choices=new Map();
    function register(key,target){
      if(claimed.has(target)||choices.has(key))throw Error('一个 SVG 对象被多项附件复用或槽位选项冲突 '+target);
      claimed.add(target);choices.set(key,target);
    }
    for(const {name,outfit,part} of parts){
      const {target,key}=part.record;
      if(outfit){
        if(!choices.has(name)){
          // Skin-only placeholders resolve to no drawing when no matching outfit is active.
          const id=externalId('SpineAbsent',slot.name,name);
          if(index.has(id))throw Error('占位附件 ID 冲突 '+id);
          commands.push({op:'create',id,tag:'g'});register(name,id);
          regions.push({target:id,slot:slot.name,key:name,placeholder:true});
        }
        (outfit.choices[slot.name]??=Object.create(null))[name]=key;
      }
      register(key,target);
      regions.push(part.record);(part.link?links:commands).push(part.command);
      if(part.mesh)meshes.push(part.mesh);
      if(part.geometry)geometry.push(part.geometry);
    }
    let empty=null;
    const timelines=Object.values(data.animations??{}).map(a=>a.slots?.[slot.name]?.attachment??[]);
    if(slot.attachment==null || timelines.some(keys=>keys.some(k=>k.name==null))) {
      empty=externalId('SpineEmpty',slot.name);
      if(index.has(empty))throw Error('空附件 ID 冲突 '+empty);
      commands.push({op:'create',id:empty,tag:'g'});register(empty,empty);
    }
    const record={id:slot.name,choices:Object.fromEntries(choices),active:slot.attachment??empty};
    readSlotTint(slot,record,losses);
    native.push({record,empty,slot});
  }
  const outfits=[];
  for(const {outfit} of layers)if(outfit){
    if(Object.keys(outfit.choices).length||outfit.bones?.length||outfit.constraints?.length)outfits.push(outfit);
    else losses.push(outfit.name+' 无可用附件');
  }
  // Some files declare an alternate skin before the skin containing its master.
  return {commands:[...commands,...links],native,regions,meshes,geometry,outfits};
}

export function readSlotTracks(clipName,animation,native,tracks,limits,losses,properties) {
  for(const [id,timelines] of Object.entries(animation.slots??{})) {
    const entry=native.find(s=>s.record.id===id);
    if(!entry){losses.push(clipName+'/'+id+' 槽位轨道缺少已映射附件');continue;}
    for(const [type,frames] of Object.entries(timelines))if(type!=='attachment')readSlotTints(clipName,id,type,frames,properties,losses);
    const keys=timelines.attachment;
    if(!keys?.length)continue;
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
export function writeSlots(rig,metadata,options,losses,context) {
  const meshes=new Map(),geometry=new Set();
  const slots=[],attachments=new Map(),supported=new Map();
  for(const slot of rig.slots??[]) {
    const byChoice=new Map(),parts=[],shapes=[],links=[];let bone=null,ok=true;
    const empty=metadata?.empty?.find(e=>e.slot===slot.id)?.choice;
    for(const [key,target] of Object.entries(slot.choices)) {
      if(key===empty)continue;
      const prior=metadata?.regions?.find(r=>r.target===target),skin=rig.skins?.find(s=>s.target===target);
      if(prior?.placeholder&&!skin&&!options.regions?.[target])continue;
      if(prior?.pathId){
        const path=context.rules.get(prior.pathId)?.path;
        if(!path||bone&&path.bone!==bone){losses.push(slot.id+'/'+key+' 的路径约束或参考骨不再匹配');ok=false;break;}
        parts.push(path.mesh);byChoice.set(key,path.mesh.data);bone=path.bone;
        continue;
      }
      if(prior?.geometryId){
        try{
          const part=writeGeometry(rig,prior,context);
          if(bone&&part.bone!==bone)throw Error('同一槽位的几何附件需要同一根骨');
          bone=part.bone;byChoice.set(key,part.data);shapes.push(prior.geometryId);
          if(prior.cutId)shapes.push(prior.cutId);
          if(part.mesh)parts.push(part.mesh);
          continue;
        }catch(error){losses.push(slot.id+'/'+key+' '+error.message);ok=false;break;}
      }
      let region=options.regions?.[target]??prior?.region;
      const link=rig.meshLinks?.find(l=>l.target===target);
      if(link&&region){links.push({key,prior,region,link});continue;}
      const detached=region&&linkedMesh(region)&&skin?.mesh?detachedMaterial(metadata,prior,region):null;
      if(detached)region=detached.region;
      const mesh=skin?.mesh&&region?.type==='mesh';
      const b=mesh?(options.meshBones?.[slot.id]??prior?.bone??rigidBone(rig,target)):rigidBone(rig,target);
      if(mesh&&b&&context.indices.has(b)&&(!bone||b===bone)){
        try{
          const entry=writeMesh(skin,b,detached?.prior??prior,region,context);
          if(detached&&prior?.parentTarget&&prior.region?.timelines!==false)
            entry.detachedSource=rig.skins.find(s=>s.target===prior.parentTarget)?.id;
          parts.push({...entry,skinName:prior?.skinName??metadata?.baseSkin??'default',slot:slot.id,attachment:prior?.attachment??key});
          bone=b;byChoice.set(key,entry.data);continue;
        }catch(error){losses.push(slot.id+'/'+key+' '+error.message);ok=false;break;}
      }
      if(skin?.mesh||region?.type==='mesh'||!b || (bone!==null && b!==bone) || !region || !(region.width>0 && region.height>0)) {
        losses.push(slot.id+'/'+key+' 需要同一刚性骨骼与外部图集尺寸映射');ok=false;break;
      }
      bone=b;byChoice.set(key,regionData(region));
    }
    for(const {key,link,prior,region} of links){
      try{
        const parent=parts.find(p=>p.skin.id===link.source);
        const entry=writeLink(link,parent,prior,region,context,metadata);
        const skinName=prior?.skinName??metadata?.baseSkin??'default',attachment=prior?.attachment??key;
        parts.push({...entry,skinName,slot:slot.id,attachment});byChoice.set(key,entry.data);
      }catch(error){losses.push(slot.id+'/'+key+' '+error.message);ok=false;}
    }
    if(!ok || !bone)continue;
    for(const part of parts)meshes.set(part.skin.id,part);
    for(const id of shapes)geometry.add(id);
    const out={name:slot.id,bone};
    writeSlotTint(slot,out);
    if(slot.active!==empty)out.attachment=slot.active;
    slots.push(out);attachments.set(slot.id,Object.fromEntries(byChoice));supported.set(slot.id,{slot,empty});
  }
  for(const {path} of context.rules.values())if(path?.native){
    const {mesh,bone}=path;
    slots.push({name:mesh.slot,bone,attachment:mesh.attachment});
    attachments.set(mesh.slot,{[mesh.attachment]:mesh.data});
    meshes.set(mesh.skin.id,mesh);
  }
  const skins=writeSkins(rig,metadata,attachments,losses,context.rules);
  for(const [id,part] of meshes){
    const destination=skins.find(s=>s.name===part.skinName)?.attachments[part.slot]?.[part.attachment];
    if(destination!==part.data)meshes.delete(id);
  }
  for(const [id,r] of context.rules)if(r.path&&!meshes.has(id))
    throw Error(id+' 所需路径附件未导出，请恢复槽位或先烘焙约束');
  for(const mesh of meshes.values())if(mesh.link&&!meshes.has(mesh.link.source))
    throw Error(mesh.slot+'/'+mesh.attachment+' 的主网格已移出衣装，请先恢复主件或解除链接');
  return {slots,skins,supported,meshes,geometry};
}
// Skin-specific internal choices are removed when writing shared attachment
// names. A baked action must never reference a name missing in every skin.
export function checkSlotFrames(rows,output,skins){
  const fail=message=>{throw Object.assign(Error(message),{at:'asset.options.bake.slots',
    hint:'请核对槽位的 regions、皮肤与原画映射。切换使用基础附件名，换装由目标皮肤替换'});};
  for(const {target,keys} of rows){
    const frames=output.slots?.[target]?.attachment;
    if(frames?.length!==keys.length)fail('槽位 '+target+' 未完整写入附件轨道');
    const names=new Set(skins.flatMap(s=>Object.keys(s.attachments?.[target]??{})));
    for(const [i,{time,name}] of frames.entries()){
      if(Math.fround(time)!==Math.fround(keys[i][0])||name!==keys[i][1])
        fail('槽位 '+target+' 的附件键回写不一致，位置 '+time+' 秒');
      if(name!=null&&!names.has(name))
        fail('槽位 '+target+' 在 '+time+' 秒的附件 '+name+' 不在导出的皮肤中');
    }
  }
}

export function writeSlotTracks(supported,tracks,consumed,losses,direct=[],duration){
  const out=new Map();
  for(const row of direct)if(!supported.has(row.target))losses.push(row.target+' 的附件键没有已导出的槽位');
  for(const [id,{slot,empty}] of supported){
    const keys=tracks[slot.parameter]&&forwardSteps(tracks[slot.parameter]),edits=forwardSteps(direct.find(r=>r.target===id)?.keys??[]);
    if(!keys&&!edits.length&&!slot.sequence)continue;
    const choice=name=>name===empty?null:name;
    const start=edits[0]?.[0]??Infinity,attachment=[];
    if(slot.sequence)for(const {time,name} of sequenceKeys(slot,duration,start))attachment.push({time,name:choice(name)});
    if(keys){
      const current=keys.filter(k=>k[0]<start);
      if(current.some((k,i)=>keys[i+1]&&k[2]!=='step'&&keys[i+1][1]!==k[1]))
        losses.push(id+' 连续附件阈值需先转换成离散换装时间');
      else{
        for(const [time,v] of current){
          const key=slot.stops.filter(s=>s.at<=v).at(-1)?.choice??slot.active;
          attachment.push({time,name:choice(key)});
        }
        consumed.add(slot.parameter);
      }
    }
    for(const [time,v] of edits)attachment.push({time,name:choice(v)});
    if(slot.sequence&&attachment.length&&Math.fround(attachment.at(-1).time)<Math.fround(duration))
      attachment.push({time:duration,name:attachment.at(-1).name});
    if(attachment.length)out.set(id,{attachment});
  }
  return Object.fromEntries(out);
}
