import {captureLibrary,referencedBones} from './binding-template.mjs';
import {documentSession} from './model.mjs';
import {collections} from './property-tracks.mjs';
import {measureRigParts,boundsFor} from './ai-rig-targets.mjs';
import {selectedSeams} from './template-seams.mjs';

// A selected group can contain another bound target. Measure each root once
// without its outer transform or the padding used when generating a new cage.
export function templateMeasure(session,overrides={}){
  const cache=new Map();
  return id=>{
    if(cache.has(id))return cache.get(id);
    let bounds=Object.hasOwn(overrides,id)?overrides[id]:undefined;
    if(bounds===undefined){
      const item={id},local=measureRigParts(session,[item]);
      bounds=boundsFor(item,local.measured,false);
    }
    if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[2]<=0||bounds[3]<=0)
      throw Error(id+' 需要局部坐标 [x,y,宽,高]');
    cache.set(id,bounds);return bounds;
  };
}

function linkedControls(rig,parts,skins,forms,spec){
  const bones=referencedBones(skins,[],rig.bones??[],[]);
  const used={bones:new Set(bones.map(b=>b.id)),skins:new Set(skins.map(s=>s.id)),
    parameters:new Set(forms.flatMap(f=>f.axes.map(a=>a.parameter)))};
  for(const seam of selectedSeams(rig,used.skins))if(seam.parameter)used.parameters.add(seam.parameter);
  for(const b of bones)for(const list of Object.values(b.drivers??{}))for(const d of list)used.parameters.add(d.parameter);
  for(const name of ['bones','parameters','slots','orders','constraints','attachments','physics']){
    used[name]??=new Set();
    for(const id of Object.keys(spec[name]??{}))used[name].add(id);
  }
  for(const row of rig.constraints??[]){
    if(used.bones.has(row.bone)||row.bones?.some(id=>used.bones.has(id)))used.constraints.add(row.id);
  }
  for(const row of rig.physics??[])if(parts.has(row.target))used.physics.add(row.id);
  for(const slot of rig.slots??[])if(Object.values(slot.choices).some(id=>parts.has(id)))used.slots.add(slot.id);
  for(const item of rig.attachments??[])if(used.bones.has(item.bone))used.attachments.add(item.id);
  return used;
}

function restrict(clip,used,parts,report){
  if(!used)return clip;
  function choose(rows,keep){
    const out=rows.filter(keep);
    report.omitted+=rows.length-out.length;
    return out;
  }
  return {...clip,
    tracks:Object.fromEntries(choose(Object.entries(clip.tracks),([id])=>used.parameters.has(id))),
    propertyTracks:choose(clip.propertyTracks??[],r=>used[collections[r.kind]]?.has(r.target)),
    materials:choose(clip.materials??[],r=>parts.has(r.target)),
    events:choose(clip.events??[],e=>used.attachments.has(e.payload?.point))};
}

function fromProject(source,spec){
  const session=documentSession({...source}),{model}=session,{rig,animation}=model;
  const parts=new Set(Object.keys(spec.parts));
  for(const id of parts)if(!session.index.has(id))throw Error('来源没有部件 '+id);
  const clips=new Map(animation.clips?.map(c=>[c.id,c]));
  const names=spec.motion===undefined?[]:[spec.motion].flat();
  if(!names.length&&!parts.size)throw Error('transfer 需要指定 parts 或 motion');
  if(names.length!==new Set(names).size)throw Error('transfer.motion 中有重复动作');
  for(const name of names)if(typeof name!=='string'||name!=='main'&&!clips.has(name))
    throw Error('来源没有动作 '+name+'，主轴直接键使用 main');
  const skins=(rig.skins??[]).filter(s=>parts.has(s.target));
  const forms=spec.forms===false?[]:(rig.forms??[]).filter(f=>parts.has(f.target));
  const outlines=(spec.outlines??spec.forms)===false?[]:(rig.outlines??[]).filter(f=>parts.has(f.target));
  const chosen=new Set(skins.map(s=>s.id));
  const report={omitted:(rig.sharedEdges??[]).filter(r=>chosen.has(r.source)!==chosen.has(r.target)).length};
  const used=parts.size&&!spec.whole?linkedControls(rig,parts,skins,[...forms,...outlines],spec):null;
  const master=names.includes('main'),selected=new Set(names.filter(id=>id!=='main'));
  const motions=(animation.clips??[]).filter(c=>selected.has(c.id)).map(c=>restrict(c,used,parts,report));
  const scoped={...(master?restrict(animation,used,parts,report):animation),clips:motions};
  const refs=spec.create?referencedBones(skins,master?[scoped,...motions]:motions,rig.bones??[],[]):[];
  const selection={master,clips:[...selected],skins:skins.map(s=>s.id),forms:forms.map(f=>f.id),
    outlines:outlines.map(f=>f.id),bones:refs.map(b=>b.id)};
  if(!master&&!motions.length&&!skins.length&&!forms.length&&!outlines.length)throw Error('所选来源部件没有可迁移的蒙皮或关键形');
  const template=captureLibrary({...model,animation:scoped},selection,templateMeasure(session,spec.sourceBounds));
  return {template,...report};
}

export function transferSource(model,spec){
  const source=spec.from===undefined?model:spec.from;
  if(source?.format==='svg-live2d.studio')return fromProject(source,spec);
  if(['svg-live2d.library','svg-live2d.forms'].includes(source?.format)&&source.version===1){
    if(spec.motion!==undefined||spec.forms!==undefined||spec.outlines!==undefined||spec.sourceBounds!==undefined||spec.whole!==undefined)
      throw Error('模板内的部件、动作与来源范围已经选定，请用 parts 等指定目标映射');
    return {template:source,omitted:0};
  }
  throw Error('transfer.from 需要原 Studio 工程、绑定库或关键形模板');
}
