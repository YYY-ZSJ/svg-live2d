import {orderedBones} from './skeleton.mjs';
import {externalId,readBoneTracks,writeBoneTracks} from './interop-spine-tracks.mjs';
import {readSlots,readSlotTracks,writeSlots,writeSlotTracks} from './interop-spine-slots.mjs';
import {eventDefinitions,readEventKeys,writeEventKeys} from './interop-spine-events.mjs';

function originOf(value=[0,0]) {
  if(!Array.isArray(value)||value.length!==2||!value.every(Number.isFinite))throw Error('原点需要两个 SVG 用户坐标');
  return value;
}
function readBones(data,origin,losses) {
  if(!Array.isArray(data.bones) || !data.bones.length)throw Error('Spine 数据缺少骨骼');
  const ids=new Set();
  const ordered=orderedBones(data.bones.map(b=>{
    if(typeof b.name!=='string'||!b.name||ids.has(b.name))throw Error('骨骼名称为空或重复');
    ids.add(b.name);return {...b,id:b.name};
  }));
  const byBone=new Map(),zero=[];
  for(const b of ordered) {
    if((b.parent && !byBone.has(b.parent)) || (b.scaleX??1)!==1 || (b.scaleY??1)!==1 || (b.shearX??0)!==0 || (b.shearY??0)!==0 ||
        (b.inherit??'normal')!=='normal' || b.skin) {
      losses.push(b.id+' 含不支持的设置姿态缩放、剪切、继承、皮肤条件或上级，略过此骨链');continue;
    }
    const [x,y]=b.parent?[0,0]:origin;
    const rawLength=b.length??0;
    if(![b.x??0,b.y??0,b.rotation??0,rawLength].every(Number.isFinite)||rawLength<0)throw Error('骨骼设置姿态数值无效 '+b.id);
    if(rawLength===0)zero.push(b.id);
    const native={id:b.id,x:x+(b.x??0),y:y-(b.y??0),angle:-(b.rotation??0),length:rawLength||1};
    if(b.parent!=null)native.parent=b.parent;
    byBone.set(b.id,native);
  }
  return {byBone,zero};
}
function durationOf(value) {
  if(!value || typeof value!=='object')return 0;
  return Object.values(value).reduce((t,v)=>Math.max(t,durationOf(v)),Number.isFinite(value.time)?value.time:0);
}
function collision(list,records,kind) {
  const ids=new Set((list??[]).map(x=>x.id));
  for(const id of records)if(ids.has(id))throw Error(kind+' ID 冲突，建议导入到只含源 SVG 的工程 '+id);
}
export function readSpine(model,index,data,options) {
  const version=data?.skeleton?.spine;
  if(typeof version!=='string'||!/^4\.2(?:\.|$)/.test(version))throw Error('需要标记为 Spine 4.2 的 JSON');
  const losses=[],origin=originOf(options.origin);
  const {byBone,zero}=readBones(data,origin,losses);
  const slots=readSlots(data,index,byBone,options,losses),limits=new Map(),clips=[],definitions=eventDefinitions(data,losses);
  collision(model.rig.bones,byBone.keys(),'骨骼');
  collision(model.rig.slots,slots.native.map(s=>s.record.id),'槽位');
  for(const r of slots.regions)if(model.rig.skins?.some(s=>s.target===r.target))throw Error('附件已绑定，请先处理旧绑定 '+r.target);
  for(const k of Object.keys(data))if(!['skeleton','bones','slots','skins','animations','events'].includes(k))losses.push('未映射的 Spine 章节 '+k);
  for(const [label,a] of Object.entries(data.animations??{})) {
    const tracks=readBoneTracks(label,a,byBone,limits,losses);
    readSlotTracks(label,a,slots.native,tracks,limits,losses);
    const events=readEventKeys(label,a.events,definitions,losses);
    for(const k of Object.keys(a))if(!['bones','slots','events'].includes(k))losses.push(label+' 未映射动画章节 '+k);
    if(Object.keys(tracks).length||events.length)clips.push({id:externalId('SpineClip',label),label,duration:durationOf(a)||1,tracks,...(events.length?{events}:{})});
  }
  collision(model.animation.clips,clips.map(c=>c.id),'片段');
  const commands=[];
  for(const [id,{min,max,label,initial=0}] of limits) {
    if(Object.hasOwn(model.rig.parameters,id))throw Error('控制参数冲突 '+id);
    commands.push({op:'param.set',id,value:{min,max:max===min?min+1:max,label},initial});
  }
  commands.push(...[...byBone.values()].map(value=>({op:'skeleton.set',value})),...slots.commands,
    ...slots.native.map(s=>({op:'slot.set',value:s.record})),...clips.map(c=>({op:'motion-clip',...c})));
  const masterInUse=Object.keys(model.animation.tracks).length||model.animation.layers?.length||model.animation.events?.length||model.animation.propertyTracks?.length||model.animation.materials?.length;
  const active=options.animation===false?null:options.animation===undefined?(masterInUse?null:clips[0]):clips.find(c=>c.label===options.animation);
  if(typeof options.animation==='string' && !active)throw Error('选定动画没有可导入的轨道 '+options.animation);
  if(active) {
    if(masterInUse)throw Error('主时间轴已有动画，请使用 animation:false 导入命名片段');
    commands.push({op:'motion-settings',duration:active.duration},...Object.entries(active.tracks).map(([name,keys])=>({op:'track',name,keys})),
      ...(active.events??[]).map(e=>({op:'motion-event',...e})));
  }
  const meta={version,origin,zero,regions:slots.regions,empty:slots.native.filter(e=>e.empty).map(e=>({slot:e.record.id,choice:e.empty})),
    clips:clips.map(c=>({id:c.id,name:c.label})),master:active?.label??null,...(definitions.size?{eventDefaults:Object.fromEntries(definitions)}:{})};
  commands.push({op:'interop.meta',format:'spine-4.2',value:meta});
  return {command:{op:'batch',commands},report:{bones:byBone.size,slots:slots.native.length,clips:clips.length,master:meta.master,losses}};
}

export function writeSpine(model,options) {
  const meta=model.interop?.['spine-4.2'],rig=model.rig,origin=originOf(options.origin??meta?.origin),losses=[];
  const bones=orderedBones(rig.bones??[]).map(b=>{
    for(const [channel,rest] of Object.entries({scaleX:1,scaleY:1,shear:0,inherit:'normal'})){
      if(b[channel]!=null&&b[channel]!==rest)losses.push(b.id+'/'+channel+' 的原生设置姿态或继承暂未转换');
      for(const driver of b.drivers?.[channel]??[])losses.push(b.id+'/'+channel+' 的驱动 '+driver.parameter+' 暂未转换');
    }
    const [x,y]=b.parent?[0,0]:origin;
    const bone={name:b.id,x:b.x-x,y:y-b.y,rotation:-b.angle,length:meta?.zero.includes(b.id)&&b.length===1?0:b.length};
    if(b.parent!=null)bone.parent=b.parent;return bone;
  });
  if(!bones.length)throw Error('工程没有可导出的层级骨骼');
  if(bones.filter(b=>b.parent==null).length!==1)throw Error('Spine 文件需要一个根骨骼');
  const {slots,skins,supported}=writeSlots(rig,meta,options,losses);
  const definitions=new Map(Object.entries(structuredClone(meta?.eventDefaults??{})));
  function convert(label,{tracks,events}) {
    const consumed=new Set(),bone=writeBoneTracks(rig,tracks,model.pose,losses,consumed);
    const attachment=writeSlotTracks(supported,tracks,consumed,losses),out={};
    if(Object.keys(bone).length)out.bones=bone;
    if(Object.keys(attachment).length)out.slots=attachment;
    if(events?.length)out.events=writeEventKeys(label,events,definitions,losses);
    for(const k of Object.keys(tracks))if(!consumed.has(k))losses.push(label+' 未映射的参数轨道 '+k);
    return out;
  }
  const animations=new Map();
  for(const clip of model.animation.clips??[]) {
    const label=meta?.clips?.find(c=>c.id===clip.id)?.name??clip.id;
    for(const r of clip.propertyTracks??[])losses.push(label+'/'+r.target+'/'+r.channel+' 的直接属性帧未映射到 Spine');
    for(const material of clip.materials??[])losses.push(label+' 的材质颜色键 '+material.id+' 未映射到槽位颜色');
    if(clip.performance?.kind==='expression')losses.push(label+' 的原生表情预设身份和强度编辑语义未映射');
    if(clip.performance?.kind==='wav-envelope')losses.push(label+' 的录音字节、音量生成设置及原声播放未映射到 Spine');
    animations.set(label,convert(label,clip));
  }
  if(Object.keys(model.animation.tracks).length||model.animation.events?.length){
    const name=options.animation??meta?.master??'animation';
    // The current editable master takes precedence over its original imported clip.
    const current=convert(name,model.animation);
    if(animations.has(name)&&JSON.stringify(animations.get(name).events??[])!==JSON.stringify(current.events??[]))losses.push(name+' 的同名片段事件被当前主时间轴替代');
    animations.set(name,current);
  }
  for(const field of ['surfaces','viewControls','viewShapes','eyes','gazes','strands','occlusion','crossings','forms','orders','constraints','physics','physicsGroups'])if(rig[field]?.length)losses.push('原生 '+field+' 未映射到 Spine');
  for(const [field,label] of [['outfits','套装'],['outfitStack','穿戴顺序'],['meshLinks','网格材质链接'],['attachments','点、边界及裁剪附件'],['deformers','变形控制链与控制格'],['sharedEdges','表面共享边界']]){
    if(rig[field]?.length)losses.push('原生 '+field+'（'+label+'）未映射到 Spine');
  }
  if(rig.bone)losses.push('旧版头部投影控制未导出');
  for(const r of model.animation.propertyTracks??[])losses.push('主轴 '+r.target+'/'+r.channel+' 的直接属性帧未映射到 Spine');
  for(const m of [...rig.materials??[],...model.animation.materials??[]])losses.push(m.id+' 的原生材质乘色、加色和 alpha 通道未映射');
  for(const driver of rig.parameterDrivers??[])losses.push('参数映射 '+driver.source+' → '+driver.target+' 需要先烘焙');
  if(rig.skins?.some(s=>!slots.some(slot=>Object.values(rig.slots?.find(v=>v.id===slot.name)?.choices??{}).includes(s.target))))losses.push('槽位外或非刚性蒙皮未导出');
  if(model.animation.layers?.length)losses.push('组合播放层需单独烘焙，已导出源片段');
  if(slots.length)losses.push('JSON 引用外部图集，区域使用已提供的尺寸与放置数据；SVG 图片和图集文件由外部准备。');
  const data={skeleton:{spine:meta?.version??'4.2.22'},bones,slots,skins,...(definitions.size?{events:Object.fromEntries(definitions)}:{}),animations:Object.fromEntries(animations)};
  return {data,report:{bones:bones.length,slots:slots.length,animations:animations.size,losses:[...new Set(losses)]}};
}
