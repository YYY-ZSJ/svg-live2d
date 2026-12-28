import {captureForms,importForms} from './form-template.mjs';
import {partSpace,axisMapping,skinMaterial} from './template-space.mjs';
import {transferSkeleton} from './template-skeleton.mjs';
import {transferClips} from './template-clips.mjs';
import {selectedSeams,transferSeams} from './template-seams.mjs';
import {migrateSkin} from './skin-retopology.mjs';
import {protectLocks} from './skin-weights.mjs';
import {transformInfluences} from './skin-influences.mjs';

export function referencedBones(skins,clips,bones,selected){
  const ids=new Set(selected);
  for(const s of skins){
    for(const row of [s.weights,s.weightLocks,...s.vertexWeights??[]]){
      for(const id of Object.keys(row??{}))ids.add(id);
    }
    if(s.foldGuard?.joint)ids.add(s.foldGuard.joint.bone);
  }
  for(const c of clips)for(const row of c.propertyTracks??[]){
    if(['bone','projection','final'].includes(row.kind))ids.add(row.target);
    if(row.channel==='offsets')for(const [,points] of row.keys)
      for(const p of points)for(const id of Object.keys(p[2]??{}))ids.add(id);
  }
  const byId=new Map(bones.map(b=>[b.id,b]));
  for(const id of ids)if(byId.get(id)?.parent)ids.add(byId.get(id).parent);
  return bones.filter(b=>ids.has(b.id));
}

export function captureLibrary(model,selection,measure){
  const {forms=[],outlines=[],bones=[],skins=[],clips=[],master=false}=selection;
  const standalone=!bones.length&&!skins.length&&!clips.length&&!master;
  const tpl=standalone||forms.length||outlines.length?
    captureForms(model,forms,measure,outlines):{forms:[],bounds:{},meshes:{},parameters:{}};
  if(standalone)return tpl;
  const motions=(model.animation.clips??[]).filter(c=>clips.includes(c.id)).map(c=>({
    id:c.id,label:c.label,duration:c.duration,tracks:c.tracks,propertyTracks:c.propertyTracks,events:c.events,
    materials:c.materials,mix:c.mix,baked:c.baked,performanceKind:c.performance?.kind
  }));
  if(master){
    let id='main';
    while(motions.some(c=>c.id===id))id+='-keys';
    const {duration,tracks,propertyTracks,materials,events,layers}=model.animation;
    motions.unshift({id,label:model.title+' · 主轴键',duration,tracks,propertyTracks,materials,events,layerCount:layers?.length});
  }
  const needed=new Set(skins);
  for(const c of motions)for(const row of c.propertyTracks??[])if(row.kind==='deform')needed.add(row.target);
  const pieces=(model.rig.skins??[]).filter(s=>needed.has(s.id));
  const references=referencedBones(pieces,motions,model.rig.bones??[],bones);
  const names=new Set(motions.flatMap(c=>Object.keys(c.tracks)));
  const sharedEdges=selectedSeams(model.rig,new Set(skins));
  for(const seam of sharedEdges)if(seam.parameter)names.add(seam.parameter);
  const constraintIds=new Set(motions.flatMap(c=>(c.propertyTracks??[]).filter(r=>r.kind==='constraint').map(r=>r.target)));
  const constraints=(model.rig.constraints??[]).filter(c=>constraintIds.has(c.id))
    .map(({id,type,target,spacingMode,positionMode})=>({id,type,target,spacingMode,positionMode}));
  for(const b of references)if(bones.includes(b.id)){
    for(const list of Object.values(b.drivers??{}))for(const d of list)names.add(d.parameter);
  }
  for(const id of names)tpl.parameters[id]=model.rig.parameters[id];
  for(const s of pieces){
    tpl.bounds[s.target]??=measure(s.target);
    delete tpl.meshes[s.target];
  }
  return structuredClone({...tpl,format:'svg-live2d.library',version:1,view:model.view,
    bones:references,skins:pieces,selectedBones:bones,selectedSkins:skins,clips:motions,constraints,
    ...sharedEdges.length&&{sharedEdges}});
}

function mapSkin(s,links,vector,sourceBones){
  const bone=id=>{
    const item=links.get(id);if(!item)throw Error('未匹配骨 '+id);
    return item.id;
  };
  function row(r){
    const out=Object.fromEntries(Object.entries(r).map(([id,v])=>[bone(id),v]));
    if(Object.keys(out).length!==Object.keys(r).length)throw Error('同一蒙皮不能将多根骨合并到同一 ID');
    return out;
  }
  if(s.weights)s.weights=row(s.weights);
  if(s.vertexWeights)s.vertexWeights=s.vertexWeights.map(row);
  if(s.bindOffsets)s.bindOffsets=s.bindOffsets.map(r=>transformInfluences(r,vector,bone));
  if(s.weightLocks)s.weightLocks=row(s.weightLocks);
  const joint=s.foldGuard?.joint;
  if(joint){
    const old=sourceBones.find(b=>b.id===joint.bone),parent=sourceBones.find(b=>b.id===old?.parent);
    const child=links.get(joint.bone),root=links.get(parent?.id);
    if(!child||!root||child.parent!==root.id)throw Error('弧弯需要对应的父子骨 '+joint.bone);
    const from=Math.min(old.length,parent.length),to=Math.min(child.length,root.length);
    if(from!==to)joint.span=joint.span/from*to;
    joint.bone=child.id;
  }
  return s;
}

function transferSkins(tpl,rig,index,measure,options,bones,report){
  const {parts={},prefix='copy-',mirror=false,maxDistance=0,replaceBindings=false}=options;
  const links=new Map();
  for(const src of tpl.skins){
    const target=parts[src.target]??src.target,existing=rig.skins.find(s=>s.target===target);
    const selected=tpl.selectedSkins.includes(src.id),id=existing?.id??prefix+src.id;
    if(!index.has(target)){report.skipped.push(src.id+'　缺少部件 '+target);continue;}
    try{
      const space=partSpace(tpl.bounds[src.target],measure(target),mirror);
      const original=src.mesh&&space.mesh(src.mesh),mesh=existing?.mesh??original;
      const material=src.mesh&&mesh?skinMaterial(space,src,mesh,maxDistance,id=>{
        const bone=bones.get(id);if(!bone)throw Error('缺少分骨修正的对应骨 '+id);
        return bone.id;
      }):null;
      const link={id,material,space,mesh,original};
      if(existing&&(!selected||!replaceBindings)){
        report.notes.push(src.id+' → '+id+'　沿用已有蒙皮');links.set(src.id,link);continue;
      }
      if(!selected)throw Error('请勾选来源蒙皮或先给目标建立网格');
      if(!existing&&rig.skins.some(s=>s.id===id))throw Error('蒙皮 ID 已存在 '+id);
      if(existing?.mesh&&!src.mesh)throw Error('刚性绑定无法直接替换网格绑定');
      let next=mapSkin({...structuredClone(src),target,id},bones,space.vector,tpl.bones);
      if(src.mesh){
        next.mesh=original;
        if(existing?.mesh)next=migrateSkin(next,mesh,material);
        if(next.foldGuard?.pins?.includes(-1))throw Error('目标网格缺失防翻固定点');
      }
      if(existing){
        if(existing.foldGuard&&!next.foldGuard)next.foldGuard=structuredClone(existing.foldGuard);
        if(existing.render&&!next.render)next.render=existing.render;
        protectLocks(existing,next);
        rig.skins[rig.skins.indexOf(existing)]=next;
      }else rig.skins.push(next);
      links.set(src.id,link);report.commands.push({op:'skin.set',value:next});
      report.notes.push(src.id+' → '+id+'　'+(existing?'重绑':'新建')+'　'+target);
    }catch(e){
      const message=src.id+'　'+e.message;
      if(options.alignSeams&&tpl.sharedEdges?.some(r=>r.source===src.id||r.target===src.id))
        throw Object.assign(Error(message),{at:'transfer.alignSeams',hint:'请核对蒙皮映射、网格和权重锁。保留目标手修可去掉 rebind'});
      report.skipped.push(message);
    }
  }
  return links;
}

// A skipped shape must not leave a stray new slider. Keep explicit mappings,
// template-only parameters and every axis used by another successful binding.
function unusedShapeAxes(tpl,map,commands){
  const unused=new Set([...tpl.forms,...tpl.outlines??[]].flatMap(f=>f.axes.map(a=>a.parameter)));
  for(const name of Object.values(map))unused.delete(name);
  for(const c of commands){
    for(const axis of c.value?.axes??[])unused.delete(axis.parameter);
    if(c.op==='motion-clip')for(const id of Object.keys(c.tracks))unused.delete(id);
    if(c.op==='seam.set')unused.delete(c.value.parameter);
    if(c.op==='skeleton.set')for(const list of Object.values(c.value.drivers??{}))for(const d of list)unused.delete(d.parameter);
  }
  return unused;
}

export function importLibrary(model,index,tpl,measure,options={}){
  if(tpl?.format==='svg-live2d.forms'){
    if(!options.createParameters)return importForms(model,index,tpl,measure,options);
    tpl={...tpl,format:'svg-live2d.library',view:model.view,bones:[],selectedBones:[],skins:[],selectedSkins:[],clips:[]};
  }
  if(tpl?.format!=='svg-live2d.library'||tpl.version!==1)throw Error('需要 Studio 绑定动作库或关键形模板');
  const report={commands:[],skipped:[],notes:[]};
  const rig={...model.rig,parameters:{...model.rig.parameters},bones:[...model.rig.bones??[]],skins:[...model.rig.skins??[]]};
  const map=options.parameters??{},created=[];
  if(options.createParameters)for(const [source,value] of Object.entries(tpl.parameters)){
    const id=map[source]??source;
    if(!Object.hasOwn(rig.parameters,id)){
      created.push({op:'param.set',id,value});rig.parameters[id]=value;
    }
  }
  const axis=id=>axisMapping(tpl.parameters,rig,map,id);
  const bones=transferSkeleton(rig,tpl,model.view,options,axis,report);
  const skins=transferSkins(tpl,rig,index,measure,options,bones,report);
  const seams=()=>transferSeams(tpl,{skins,rig,index,tree:model.source.svg,axis},options,report);
  if(!options.alignSeams)seams();
  const meshes={...tpl.meshes,...Object.fromEntries(tpl.skins.filter(s=>s.mesh).map(s=>[s.target,s.mesh]))};
  const forms=importForms({...model,rig},index,{...tpl,meshes,format:'svg-live2d.forms'},measure,options);
  report.commands.push(...forms.command.commands);report.skipped.push(...forms.skipped);report.notes.push(...forms.notes);
  transferClips(tpl,model.animation,{axis,bones,skins,rig,index,view:model.view},options,report);
  // Insert dependent edge vertices only after the target and imported
  // shape keys and Deform rows exist. Native retopology updates both sets.
  if(options.alignSeams)seams();
  if(created.length){
    const unused=forms.skipped.length?unusedShapeAxes(tpl,map,report.commands):null;
    const keep=created.filter(c=>!unused?.has(c.id));
    report.commands.unshift(...keep);
    report.notes.unshift(...keep.map(c=>'新建参数 '+c.id));
  }
  const surfaces=Array.from(skins,([source,{id,material}])=>({source,id,outside:material?.outside??0,distance:material?.distance??0}));
  return {command:{op:'batch',commands:report.commands,expectRevision:model.revision},notes:report.notes,skipped:report.skipped,surfaces,
    ...report.keptSeams&&{keptSeams:report.keptSeams},...report.alignment&&{alignment:report.alignment}};
}
