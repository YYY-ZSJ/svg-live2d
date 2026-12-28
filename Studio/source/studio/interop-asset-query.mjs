import {page,compact} from './interop-asset-report.mjs';
import {inspectAtlas,atlasFor} from './interop-asset-textures.mjs';
import {durationOf} from './interop-spine-animations.mjs';
import {eventDefinitions,eventPayload} from './interop-spine-events.mjs';
import {clipHits} from './motion-events.mjs';
import {reviewPhysics} from './cubism-physics-review.mjs';

export const topics=['params','textures','sequences','clips','events','issues'];
const size=value=>Object.keys(value??{}).length;
const list=value=>Array.isArray(value)?value:[];
function* parts(skins){
  for(const skin of list(skins))for(const [slot,entries] of Object.entries(skin.attachments??{}))
    for(const [id,part] of Object.entries(entries))yield {skin:skin.name,slot,id,part};
}

function* attachmentTracks(animation){
  for(const [skin,slots] of Object.entries(animation.attachments??{}))
    for(const [slot,items] of Object.entries(slots))for(const [id,row] of Object.entries(items))
      yield {skin,slot,id,row};
}

function eventValues(payload){
  if(!payload||typeof payload!=='object')return {};
  const {string:value,int,float,audio,volume,balance}=payload;
  return {value,int,float,audio,volume,balance};
}

function tintKeyCount(track){
  let count=0;
  for(const k of ['rgb','rgba','rgb2','rgba2','alpha'])count+=track[k]?.length??0;
  return count;
}

function* spineRows(data,topic){
  if(topic==='textures'||topic==='sequences'){
    for(const {skin,slot,id,part} of parts(data.skins)){
      const type=part.type??'region',seq=part.sequence;
      if(!['region','mesh','linkedmesh'].includes(type)||topic==='sequences'&&!seq)continue;
      yield {slot,id,skin,type,path:part.path??part.name??id,frames:seq?.count,start:seq?.start,digits:seq?.digits,setup:seq?.setup};
    }
  }
  if(!['clips','sequences','events'].includes(topic))return;
  const definitions=topic==='events'?eventDefinitions(data,[]):null;
  for(const [clip,animation] of Object.entries(data.animations??{})){
    if(topic==='events'){
      for(const {name,time=0,...payload} of list(animation.events)){
        const def=definitions.get(name);
        yield {clip,name,time,...eventValues(def?eventPayload(def,payload,name,[]):payload)};
      }
    }else if(topic==='clips'){
      let deformKeys=0,deformCurves=0,boneKeys=0,boneCurves=0;
      for(const axes of Object.values(animation.bones??{}))
        for(const keys of Object.values(axes??{}))for(const key of list(keys)){
          boneKeys++;
          if(Array.isArray(key?.curve))boneCurves+=Math.floor(key.curve.length/4);
        }
      for(const {row} of attachmentTracks(animation))for(const key of list(row.deform)){
        deformKeys++;
        if(Array.isArray(key?.curve))deformCurves++;
      }
      let attachmentKeys=0,tintKeys=0;
      for(const track of Object.values(animation.slots??{})){
        attachmentKeys+=track.attachment?.length??0;
        tintKeys+=tintKeyCount(track);
      }
      yield {clip,duration:Math.fround(durationOf(animation)),bones:size(animation.bones),boneKeys:boneKeys||undefined,boneCurves:boneCurves||undefined,slots:size(animation.slots),events:animation.events?.length??0,
        orderKeys:animation.drawOrder?.length,deformKeys:deformKeys||undefined,deformCurves:deformCurves||undefined,
        attachmentKeys:attachmentKeys||undefined,tintKeys:tintKeys||undefined};
    }else{
      for(const [slot,track] of Object.entries(animation.slots??{})){
        const tintKeys=tintKeyCount(track)||undefined;
        if(track.attachment||tintKeys)yield {clip,slot,attachmentKeys:track.attachment?.length,tintKeys};
      }
      for(const {skin,slot,id,row} of attachmentTracks(animation))
        if(row.sequence)yield {clip,skin,slot,id,keys:row.sequence.length,mode:row.sequence[0]?.mode};
    }
  }
}

function* atlasRows(atlas,topic){
  if(topic==='issues')for(const issue of atlas.issues)yield {issue};
  if(topic!=='textures'&&topic!=='sequences')return;
  for(const p of atlas.pages)for(const {key,identity,rect} of p.tiles){
    if(topic==='sequences'&&identity.atlasIndex==null)continue;
    yield {page:p.file,id:key,index:identity.atlasIndex,width:rect.width,height:rect.height,rotate:rect.angle,pma:p.pma};
  }
}

function* studioEvents(animation){
  for(const {id,name,time,payload} of animation.events??[])yield {id,name,time,first:time,...eventValues(payload)};
  for(const clip of animation.clips??[]){
    if(!clip.events?.length)continue;
    const layers=(animation.layers??[]).filter(l=>l.clip===clip.id);
    for(const key of clip.events){
      let first,layer;
      for(const l of layers)clipHits(l,key,clip,l.start,l.end,t=>{
        if(first===undefined||t<first){first=t;layer=l.id;}
        return false;
      });
      yield {clip:clip.id,id:key.id,name:key.name,time:key.time,first,layer,...eventValues(key.payload)};
    }
  }
}

function* studioRows(data,topic){
  const {animation,rig}=data;
  if(topic==='events')yield* studioEvents(animation);
  if(topic==='params')for(const [id,p] of Object.entries(rig.parameters))
    yield {id,channel:p.channel,min:p.min,max:p.max,default:p.default,keys:animation.tracks?.[id]?.length};
  if(topic==='textures'){
    for(const [id,r] of Object.entries(data.resources??{}))if(r.mime?.startsWith('image/'))yield {id,mime:r.mime};
    for(const r of data.interop?.['spine-4.2']?.regions??[])
      if(r.region)yield {slot:r.slot,id:r.key,target:r.target,path:r.region.path};
  }
  if(topic==='clips')for(const c of animation.clips??[]){
    const rows=c.propertyTracks??[];
    const count=kind=>rows.reduce((n,r)=>n+(r.kind===kind?r.keys.length:0),0)||undefined;
    let attachmentKeys=count('slot')??0;
    for(const slot of rig.slots??[])if(slot.parameter)attachmentKeys+=c.tracks?.[slot.parameter]?.length??0;
    yield {id:c.id,label:c.label,source:c.mix?.source,native:c.performance?.kind==='expression'?'expression':undefined,duration:c.duration,tracks:size(c.tracks),properties:rows.length,
      events:c.events?.length??0,orderKeys:count('order'),deformKeys:count('deform'),attachmentKeys:attachmentKeys||undefined,tintValues:count('tint')};
  }
  if(topic==='sequences'){
    const slots=[];
    for(const s of rig.slots??[]){
      if(s.sequence)yield {slot:s.id,frames:s.sequence.frames.length,mode:s.sequence.mode,fps:s.sequence.fps,
        index:s.sequence.index,reverse:s.sequence.reverse};
      if(s.parameter)slots.push(s);
    }
    for(const c of [animation,...animation.clips??[]]){
      const clip=c.id??'main';
      for(const {id:slot,parameter} of slots)if(c.tracks?.[parameter])
        yield {clip,slot,parameter,attachmentKeys:c.tracks[parameter].length};
      const tints=new Map();
      for(const r of c.propertyTracks??[]){
        if(r.kind==='slot')yield {clip,slot:r.target,attachmentKeys:r.keys.length};
        if(r.kind==='tint')tints.set(r.target,(tints.get(r.target)??0)+r.keys.length);
      }
      for(const [slot,tintValues] of tints)yield {clip,slot,tintValues};
    }
  }
}

function* pendulumRows(chains){
  for(const c of list(chains)){
    if(!c?.id)continue;
    const head={file:'assets.json',chain:c.id};
    if(c.mixParameter)yield {...head,id:c.mixParameter,role:'Mix'};
    if(c.input)yield {...head,id:c.input,role:'Input'};
    for(const input of list(c.inputs))yield {...head,id:input?.parameter,role:'Input',type:input?.channel,gain:input?.gain};
    for(const [i,s] of list(c.segments).entries())for(const out of list(s?.outputs??[s]))
      yield {...head,id:out?.output,role:'Output',segment:i+1,type:out?.channel,gain:out?.gain};
  }
}

function* cubismRows(data,topic,entry){
  if(!entry&&Array.isArray(data.assets)){
    if(topic==='issues'){
      for(const issue of data.losses)yield {issue};
      yield* reviewPhysics(data).issues;
    }
    for(const item of data.external){
      if(topic==='textures'&&item.role==='Textures')yield {file:item.file};
      if(topic==='issues')yield {file:item.file,issue:'仅登记外部引用 '+item.role};
    }
    const native=topic==='params'&&Array.isArray(data.pendulums);
    for(const a of data.assets)if(!native||a.role!=='physics')yield* cubismRows(a.data,topic,a);
    if(native)yield* pendulumRows(data.pendulums);
    return;
  }
  const file=entry?.name;
  if(topic==='events')for(const {Time,Value} of list(data.UserData))yield {file,clip:entry?.id,time:Time,value:Value};
  if(topic==='params'){
    for(const p of list(data.display?.Parameters??data.Parameters))
      yield {id:p.Id,file,name:p.Name,group:p.GroupId,blend:p.Blend,value:p.Value,keys:list(entry?.timeKeys?.[p.Id]).length||undefined};
    for(const c of list(data.Curves))yield {id:c.Id,file,target:c.Target,values:c.Segments?.length};
    for(const chain of list(data.PhysicsSettings))for(const role of ['Input','Output'])
      for(const row of list(chain[role]))yield {id:(row.Source??row.Destination)?.Id,file,role,chain:chain.Id,type:row.Type};
    for(const group of list(data.Groups))for(const part of list(group)){
      yield {id:part.Id,file,role:'Part'};
      for(const id of list(part.Link))yield {id,file,role:'Link',part:part.Id};
    }
  }
  if(topic==='clips'&&(data.Curves||data.Type==='Live2D Expression'))
    yield {file,id:entry?.id,label:entry?.label,group:entry?.group,native:entry?.native,
      duration:Number.isFinite(entry?.duration)&&entry.duration>0?entry.duration:data.Meta?.Duration,
      expressionKeys:entry?.timeKeys&&typeof entry.timeKeys==='object'?
        Object.values(entry.timeKeys).reduce((n,keys)=>n+list(keys).length,0):undefined,
      loop:data.Meta?.Loop,fps:data.Meta?.Fps,curves:data.Curves?.length,parameters:data.Parameters?.length,events:data.UserData?.length??0};
}

function summary(format,data){
  if(format==='studio')return {parameters:size(data.rig.parameters),mainTracks:size(data.animation.tracks),clips:data.animation.clips?.length??0,
    layers:data.animation.layers?.length??0,slots:data.rig.slots?.length??0,resources:size(data.resources)};
  if(format==='spine-atlas')return {pages:data.pages.length,regions:data.pages.reduce((n,p)=>n+p.tiles.length,0),issues:data.issues.length};
  if(format==='spine-4.2'){
    let textures=0,sequences=0;
    for(const {part} of parts(data.skins)){
      if(['mesh','linkedmesh','region'].includes(part.type??'region'))textures++;
      if(part.sequence)sequences++;
    }
    return {version:data.skeleton.spine,bones:data.bones?.length,slots:data.slots?.length,clips:size(data.animations),textures,sequences};
  }
  if(format==='cubism-model3')return {files:data.assets.length,clips:data.assets.filter(a=>['motion','expression'].includes(a.role)).length,
    groups:size(data.groups),external:data.external.length,issues:data.losses.length+reviewPhysics(data).issues.length,
    nativePendulums:list(data.pendulums).length||undefined};
  return {parameters:data.Parameters?.length??data.display?.Parameters?.length,curves:data.Curves?.length,duration:data.Meta?.Duration,
    groups:data.Groups?.length,physics:data.PhysicsSettings?.length};
}

export function queryAsset(file,{format,name,bytes,data},[topic,...filter]){
  if(topic&&!topics.includes(topic))throw Error('查询主题可选 '+topics.join('、'));
  if(format==='spine-atlas')data=inspectAtlas(file,data);
  const head={format,name,bytes};
  if(!topic){
    if(format==='spine-4.2')head.atlas=!!atlasFor(file);
    return compact({...head,...summary(format,data)});
  }
  const rows=format==='studio'?studioRows:format==='spine-4.2'?spineRows:format==='spine-atlas'?atlasRows:cubismRows;
  return {format,...page(topic,rows(data,topic),filter)};
}
