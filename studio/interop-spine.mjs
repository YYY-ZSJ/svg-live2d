import {outlineLosses} from './interop-outline-losses.mjs';
import {ruleSections,readRules,writeRules,readRuleTracks,writeRuleTracks} from './interop-spine-constraints.mjs';
import {geometric,geometryCommands} from './interop-spine-geometry.mjs';
import {restoreBoneCurves} from './interop-spine-curves.mjs';
import {readOrder,writeOrder} from './interop-spine-order.mjs';
import {readBlends,writeBlends} from './interop-spine-blend.mjs';
import {writeSlotTints} from './interop-spine-tint.mjs';
import {clipNames,durationOf,preserveTail,reportReplacement} from './interop-spine-animations.mjs';
import {skinLayers} from './interop-spine-outfits.mjs';
import {readBones,writeBones} from './interop-spine-bones.mjs';
import {meshSpaces} from './interop-spine-mesh.mjs';
import {sequenceAttachments} from './interop-spine-frames.mjs';
import {planImages} from './interop-spine-images.mjs';
import {readDeforms,writeDeforms} from './interop-spine-deform.mjs';
import {externalId,readBoneTracks,writeBoneTracks,writeDirectBones} from './interop-spine-tracks.mjs';
import {readSlots,readSlotTracks,writeSlots,writeSlotTracks,checkSlotFrames} from './interop-spine-slots.mjs';
import {eventDefinitions,readEventKeys,writeEventKeys} from './interop-spine-events.mjs';

function originOf(value=[0,0]) {
  if(!Array.isArray(value)||value.length!==2||!value.every(Number.isFinite))throw Error('原点需要两个 SVG 用户坐标');
  return value;
}
function collision(list,records,kind) {
  const ids=new Set((list??[]).map(x=>x.id));
  for(const id of records)if(ids.has(id))throw Error(kind+' ID 冲突，建议导入到只含源 SVG 的工程 '+id);
}
export function readSpine(model,index,data,options) {
  const version=data?.skeleton?.spine;
  if(typeof version!=='string'||!/^4\.2(?:\.|$)/.test(version))throw Error('需要标记为 Spine 4.2 的 JSON');
  const losses=[],origin=originOf(options.origin);
  if(!['curve','first'].includes(options.transformShear??'curve'))throw Error('剪切权重读取方式应为 curve 或 first');
  const expanded=sequenceAttachments(data,index,options,losses,durationOf);
  data=expanded.data;options=expanded.options;
  const layers=skinLayers(data,options,losses);
  const {byBone,zero,axes}=readBones(data,origin,losses,layers);
  const images=planImages(model,index,data,byBone,options,losses);
  const context={layers,origin,axes,data,paths:new Map(),space:meshSpaces(images.model,[...byBone.values()]),bounds:images.options.meshBounds,names:data.bones.map(b=>b.name)};
  const rules=readRules(data,byBone,context,losses);
  collision(model.rig.constraints,rules.map(r=>r.rule.id),'约束');
  const slots=readSlots(data,images.index,byBone,images.options,losses,context),limits=new Map(),clips=[],still=[],definitions=eventDefinitions(data,losses);
  const order=readOrder(images.model,data,slots,losses);
  if(order.rule)collision(model.rig.orders,[order.rule.id],'绘序');
  const geometry=geometryCommands(slots,order.rule,losses);
  collision(model.rig.attachments,geometry.map(c=>c.value.id),'几何附件');
  collision(model.rig.bones,byBone.keys(),'骨骼');
  collision(model.rig.outfits,slots.outfits.map(o=>o.id),'套装');
  collision(model.rig.meshLinks,slots.meshes.filter(m=>m.link).map(m=>m.link.id),'链接网格');
  collision(model.rig.slots,slots.native.map(s=>s.record.id),'槽位');
  for(const r of slots.regions)if(model.rig.skins?.some(s=>s.target===r.target))throw Error('附件已绑定，请先处理旧绑定 '+r.target);
  for(const k of Object.keys(data))if(!['skeleton','bones','slots','skins','animations','events',...ruleSections].includes(k))losses.push('未映射的 Spine 章节 '+k);
  const boneCurves=Object.create(null),deformCurves=Object.create(null);
  for(const [label,a] of Object.entries(data.animations??{})) {
    const id=externalId('SpineClip',label),curves=[],deforms=Object.create(null);
    const propertyTracks=readDeforms(label,a.attachments,slots.meshes,losses,deforms);
    if(Object.keys(deforms).length)deformCurves[id]=deforms;
    const tracks=readBoneTracks(label,a,byBone,limits,losses,propertyTracks,rules.length>0,curves);
    if(curves.length)boneCurves[id]=curves;
    readRuleTracks(label,a,rules,propertyTracks,losses,options);
    readSlotTracks(label,a,slots.native,tracks,limits,losses,propertyTracks);
    order.track?.(label,a.drawOrder,propertyTracks);
    const events=readEventKeys(label,a.events,definitions,losses);
    for(const k of Object.keys(a))if(!['bones','slots','events','attachments','drawOrder',...ruleSections].includes(k))losses.push(label+' 未映射动画章节 '+k);
    if(!Object.keys(tracks).length&&!events.length&&!propertyTracks.length){
      losses.push(label+' 无可用动画轨');
      continue;
    }
    const duration=durationOf(a);
    if(!duration)still.push(id);
    clips.push({id,label,duration:duration||1,tracks,
      ...(events.length?{events}:{}),...(propertyTracks.length?{propertyTracks}:{})});
  }
  collision(model.animation.clips,clips.map(c=>c.id),'片段');
  const commands=images.commands(slots.regions);
  const imageCount=commands.filter(c=>c.op==='create').length;
  for(const [id,{min,max,label,initial=0}] of limits) {
    if(Object.hasOwn(model.rig.parameters,id))throw Error('控制参数冲突 '+id);
    commands.push({op:'param.set',id,value:{min,max:max===min?min+1:max,label,timePrecision:'float32'},initial});
  }
  commands.push(...[...byBone.values()].map(value=>({op:'skeleton.set',value})),...slots.commands,
    ...slots.native.map(s=>({op:'slot.set',value:s.record})),...readBlends(model.rig,slots.native,losses),
    ...(order.rule?[{op:'order.set',value:order.rule}]:[]),
    ...geometry,...rules.map(({rule:value})=>({op:'constraint.set',value})),...slots.outfits.map(({name,...value})=>({op:'outfit.set',value})),...clips.map(c=>({op:'motion-clip',...c})));
  const masterInUse=Object.keys(model.animation.tracks).length||model.animation.layers?.length||model.animation.events?.length||model.animation.propertyTracks?.length||model.animation.materials?.length;
  const active=options.animation===false?null:options.animation===undefined?(masterInUse?null:clips[0]):clips.find(c=>c.label===options.animation);
  if(typeof options.animation==='string' && !active)throw Error('选定动画没有可导入的轨道 '+options.animation);
  if(active) {
    if(masterInUse)throw Error('主时间轴已有动画，请使用 animation:false 导入命名片段');
    commands.push({op:'motion-settings',duration:active.duration},...Object.entries(active.tracks).map(([name,keys])=>({op:'track',name,keys})),
      ...(active.events?.length?[{op:'interop.events',clip:active.id}]:[]),
      ...(active.propertyTracks??[]).map(value=>({op:'property-set',id:value.id,value})));
  }
  const ids=rules.map(({rule,section,name,physics})=>({id:rule.id,section,name,...(physics?.globals.length?{globals:physics.globals}:{})}));
  const referenceScale=rules.find(r=>r.physics)?.physics.scale;
  const meta={version,origin,zero,...(referenceScale?{referenceScale}:{}),...(ids.length?{rules:ids}:{}),...(Object.keys(axes).length?{axes}:{}),baseSkin:options.skin??'default',variants:slots.outfits.map(({id,name,choices})=>({id,name,choices})),regions:slots.regions,empty:slots.native.filter(e=>e.empty).map(e=>({slot:e.record.id,choice:e.empty})),
    ...(Object.keys(boneCurves).length&&{boneCurves}),...(Object.keys(deformCurves).length&&{deformCurves}),
    ...(still.length&&{still}),clips:clips.map(c=>({id:c.id,name:c.label})),master:active?.label??null,...(definitions.size?{eventDefaults:Object.fromEntries(definitions)}:{})};
  commands.push({op:'interop.meta',format:'spine-4.2',value:meta});
  const count=kind=>clips.reduce((n,c)=>n+(c.propertyTracks?.filter(r=>r.kind===kind).length??0),0);
  const meshCounts={images:imageCount,links:slots.meshes.filter(m=>m.link).length,meshes:slots.meshes.filter(m=>!m.kind).length,geometry:geometry.length,paths:context.paths.size,pathDeforms:count('path'),bounds:count('bounds'),deforms:count('deform'),projections:count('projection'),tints:count('tint'),orders:count('order')};
  return {command:{op:'batch',commands},report:{bones:byBone.size,constraints:rules.length,slots:slots.native.length,outfits:slots.outfits.length,clips:clips.length,master:meta.master,...meshCounts,...expanded.report&&{sequences:expanded.report},losses}};
}

export function spineMasterName(model,options){
  const name=options.animation??model.interop?.['spine-4.2']?.master??'animation';
  if(typeof name!=='string')throw Object.assign(Error('Spine 导出动作名需要字符串'),{
    at:'asset.options.animation',hint:'请指定主轴动作名，animation:false 仅用于导入'
  });
  return name;
}

export function writeSpine(model,options,{deforms:requiredDeforms=[],slots:requiredSlots=[],bones:baked}={}) {
  const meta=model.interop?.['spine-4.2'],rig=model.rig,origin=originOf(options.origin??meta?.origin),losses=outlineLosses(model);
  const bones=writeBones(rig,meta,origin,losses);
  if(!bones.length)throw Error('工程没有可导出的层级骨骼');
  if(bones.filter(b=>b.parent==null).length!==1)throw Error('Spine 文件需要一个根骨骼');
  const context={origin,space:meshSpaces(model,rig.bones),bounds:options.meshBounds,indices:new Map(bones.map((b,i)=>[b.name,i]))};
  const {records:rules,sections}=writeRules(rig,meta,losses,context);
  context.rules=rules;
  const {slots,skins,supported,meshes,geometry}=writeSlots(rig,meta,options,losses,context);
  for(const id of requiredDeforms){
    const mesh=meshes.get(id);
    if(!mesh||(mesh.kind??'deform')!=='deform')
      throw Object.assign(Error('指定的修形网格 '+id+' 没有可导出的 Spine 槽位'),{
        hint:'请检查槽位中的原画、regions 的 mesh 尺寸、meshBones 参考骨与 meshBounds 范围。可用原生 motion-bake 保留修形'
      });
  }
  const conditional=new Set(skins.flatMap(s=>s.bones??[]));
  for(const bone of bones)if(conditional.has(bone.name))bone.skin=true;
  writeBlends(rig,slots,supported,losses);
  const drawOrder=writeOrder(rig,supported,losses,geometry);
  const hasSequences=[...supported.values()].some(s=>s.slot.sequence);
  const definitions=new Map(Object.entries(structuredClone(meta?.eventDefaults??{})));
  const curveInfo={};
  const activeId=meta?.master!=null?externalId('SpineClip',meta.master):null;
  function convert(label,{id,tracks,events,propertyTracks=[],duration},requireOrder=false,bakedBones) {
    const source=bakedBones?{...rig,bones:rig.bones.filter(b=>!bakedBones.targets.has(b.id))}:rig;
    const consumed=new Set(bakedBones?.parameters),bone=writeBoneTracks(source,tracks,model.pose,losses,consumed);
    writeDirectBones(rig,bone,propertyTracks.filter(r=>r.kind==='bone'||r.kind==='projection'),losses);
    const sourceId=id??activeId,counts=id&&label===name?{}:curveInfo;
    const saved=meta?.boneCurves?.[sourceId];
    if(saved)restoreBoneCurves(bone,saved,counts,label,bakedBones?.targets);
    const attachment=writeSlotTracks(supported,tracks,consumed,losses,propertyTracks.filter(r=>r.kind==='slot'),duration),out={};
    const controls=propertyTracks.filter(r=>r.kind==='constraint');
    for(const id of bakedBones?.rules??[])if(rules.has(id))controls.push({target:id,channel:'mix',keys:[[0,0]]});
    writeRuleTracks(label,controls,rules,out,losses);
    writeSlotTints(slots,supported,propertyTracks.filter(r=>r.kind==='tint'),attachment,losses);
    const order=drawOrder(label,propertyTracks.filter(r=>r.kind==='order'),requireOrder);
    if(order?.length)out.drawOrder=order;
    if(Object.keys(bone).length)out.bones=bone;
    if(Object.keys(attachment).length)out.slots=attachment;
    const offsets=propertyTracks.filter(r=>['deform','bounds','path'].includes(r.kind));
    const deforms=writeDeforms(label,offsets,meshes,losses,meta?.deformCurves?.[sourceId],counts);
    for(const r of propertyTracks)if(!['bone','projection','deform','bounds','path','tint','order','slot','constraint'].includes(r.kind))
      losses.push(label+'/'+r.target+'/'+r.channel+' 的直接属性帧未映射到 Spine');
    if(Object.keys(deforms).length)out.attachments=deforms;
    if(events?.length)out.events=writeEventKeys(label,events,definitions,losses);
    for(const k of Object.keys(tracks))if(!consumed.has(k))losses.push(label+' 未映射的参数轨道 '+k);
    return out;
  }
  const animations=new Map(),a=model.animation,clips=a.clips??[],tails={};
  const still=new Set(meta?.still);
  const hasMaster=Object.keys(a.tracks).length||a.events?.length||a.propertyTracks?.length||(!clips.length&&hasSequences);
  const name=hasMaster?spineMasterName(model,options):undefined;
  const {names,renamed}=clipNames(clips,meta,name,losses);
  for(const clip of clips) {
    const label=names.get(clip.id);
    for(const material of clip.materials??[])losses.push(label+' 的材质颜色键 '+material.id+' 未映射到槽位颜色');
    if(clip.performance?.kind==='expression')losses.push(label+' 的原生表情预设身份和强度编辑语义未映射');
    if(clip.performance?.kind==='audio')losses.push(label+' 的独立声音和混音设置未映射到 Spine');
    if(clip.performance?.kind==='wav-envelope')losses.push(label+' 的录音字节、音量生成设置及原声播放未映射到 Spine');
    const action=convert(label,clip);
    if(label!==name)preserveTail(label,action,clip.duration,tails,losses,{still:still.has(clip.id)});
    animations.set(label,action);
  }
  let masterEdit;
  if(hasMaster){
    const current=convert(name,model.animation,options.bake?.orders,baked);
    checkSlotFrames(requiredSlots,current,skins);
    masterEdit=reportReplacement(name,animations.get(name),current,requiredSlots,losses);
    preserveTail(name,current,a.duration,tails,losses,{still:name===meta?.master&&still.has(activeId),
      events:options.bake?.events,partial:a.layers?.some(l=>l.enabled&&l.weight)});
    animations.set(name,current);
  }
  for(const field of ['surfaces','viewControls','viewShapes','eyes','gazes','strands','occlusion','crossings','forms','physics','physicsGroups','sliders','pendulums','blendGroups'])if(rig[field]?.length)losses.push('原生 '+field+' 未映射到 Spine');
  for(const outfit of rig.outfits??[])if(!meta?.variants?.some(v=>v.id===outfit.id)||
    ['physics','pendulums','requires','exclusive'].some(k=>outfit[k]?.length))
    losses.push('原生 outfits（套装或专属骨、约束）未映射 '+outfit.id);
  for(const link of rig.meshLinks??[])if(!meshes.get(link.id)?.link)losses.push('原生 meshLinks（网格材质链接）未映射 '+(link.id??link));
  for(const [field,label] of [['outfitStack','穿戴顺序'],['deformers','变形控制链与控制格'],['sharedEdges','表面共享边界']]){
    if(rig[field]?.length)losses.push('原生 '+field+'（'+label+'）未映射到 Spine');
  }
  for(const shape of rig.attachments??[])if(!geometry.has(shape.id))losses.push('原生 attachments（点、边界及裁剪附件）未映射 '+(shape.id??shape));
  if(rig.bone)losses.push('旧版头部投影控制未导出');
  for(const m of [...rig.materials??[],...model.animation.materials??[]])losses.push(m.id+' 的原生材质乘色、加色和 alpha 通道未映射');
  for(const driver of rig.parameterDrivers??[])losses.push('参数映射 '+driver.source+' → '+driver.target+' 需要先烘焙');
  if(rig.skins?.some(s=>!slots.some(slot=>Object.values(rig.slots?.find(v=>v.id===slot.name)?.choices??{}).includes(s.target))))losses.push('槽位外或非刚性蒙皮未导出');
  if(model.animation.layers?.length)losses.push('组合播放层需单独烘焙，已导出源片段');
  const usesImages=skins.some(s=>Object.values(s.attachments).some(parts=>Object.values(parts).some(r=>!geometric(r))));
  if(usesImages)losses.push('JSON 引用外部图集，区域使用已提供的尺寸与放置数据。SVG 图片和图集文件由外部准备。');
  const skeleton={spine:meta?.version??(sections.physics?'4.2.121':'4.2.22')};
  if(sections.physics&&meta?.referenceScale)skeleton.referenceScale=meta.referenceScale;
  const data={skeleton,bones,slots,skins,...sections,...(definitions.size?{events:Object.fromEntries(definitions)}:{}),animations:Object.fromEntries(animations)};
  return {data,report:{bones:bones.length,constraints:rules.size,slots:slots.length,skins:skins.length,links:[...meshes.values()].filter(m=>m.link).length,meshes:[...meshes.values()].filter(m=>!m.kind).length,geometry:geometry.size,paths:sections.path?.length??0,animations:animations.size,...curveInfo,...tails,...renamed&&{renamed},...masterEdit&&{masterEdit},...hasSequences&&{sequences:'原生序列展开为插槽附件键'},losses:[...new Set(losses)]}};
}
