import {fields} from './ai-cues.mjs';
import {templateSources,templateTargets} from './template-mapping-panel.mjs';

const kinds=['parts','bones','parameters','slots','constraints','orders','attachments','physics'];
const switches=['whole','forms','outlines','mirror','rebind','create','allowPartial','alignSeams'];

function map(value,path){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error(path+' 需要源名到目标名的对象');
  return Object.entries(value);
}

function names(value,path){
  const entries=map(value,path);
  for(const [key,name] of entries)if(!key.trim()||typeof name!=='string'||!name.trim())
    throw Error(path+' 需要有效的来源和目标名');
  return Object.assign(Object.create(null),value);
}

export function transferSpec(input){
  fields(input,['from','motion','play','prefix','sourceBounds','bounds','scale','offset','maxDistance','choices','check',...kinds,...switches],'transfer');
  const spec={prefix:'copy-',...input};
  if(typeof spec.prefix!=='string')throw Error('transfer.prefix 需要字符串');
  for(const key of switches)if(spec[key]!==undefined&&typeof spec[key]!=='boolean')throw Error('transfer.'+key+' 需要布尔值');
  for(const key of kinds)spec[key]=names(spec[key]===undefined?{}:spec[key],'transfer.'+key);
  if(spec.choices!==undefined)for(const [,choices] of map(spec.choices,'choices'))names(choices,'choices');
  for(const key of ['sourceBounds','bounds'])if(spec[key]!==undefined)map(spec[key],key);
  if(spec.check!==undefined)fields(spec.check,['from','to','fps'],'transfer.check');
  if(spec.maxDistance!==undefined&&(!Number.isFinite(spec.maxDistance)||spec.maxDistance<0))throw Error('maxDistance 需要非负数');
  if(spec.offset!==undefined&&(!Array.isArray(spec.offset)||spec.offset.length!==2||!spec.offset.every(Number.isFinite)))
    throw Error('offset 需要 [水平,垂直] 平移量');
  return spec;
}

function missing(kind,id,name,choices){
  const error=Error('缺少 '+kind+' 映射 '+id+' → '+name);
  error.at='transfer.'+kind+'.'+id;
  const options=choices.slice(0,4).join(' ');
  error.hint=options?'目标候选 '+options+'。请在 transfer.'+kind+' 中指定对应名':
    ['bones','parameters'].includes(kind)?'请指定已有控制或用 create:true 新建':'请先在目标工程补齐相应部件';
  return error;
}

export function inspectMappings(session,template,spec){
  const rig=session.model.rig,sources=templateSources(template),groups=new Map();
  for(const {kind,id} of sources){
    if(!groups.has(kind))groups.set(kind,new Set());
    groups.get(kind).add(id);
  }
  for(const kind of kinds)for(const id of Object.keys(spec[kind]))if(!groups.get(kind)?.has(id))
    throw Error('本次选区没有 '+kind+' 来源 '+id+'，请检查名称或动作范围');
  const measured=Object.keys(template.bounds??{});
  for(const key of ['sourceBounds','bounds']){
    const ids=new Set(key==='sourceBounds'?measured:measured.map(id=>spec.parts[id]??id));
    for(const id of Object.keys(spec[key]??{}))if(!ids.has(id))throw Error('本次选区不需要 '+key+'.'+id+'，请核对部件名');
  }
  const selected=new Set(template.selectedBones),issues=[];
  for(const [kind,ids] of groups){
    const choices=templateTargets(kind,rig,session.index),available=new Set(choices),destinations=new Map();
    for(const id of ids){
      const clone=spec.create&&kind==='bones'&&selected.has(id);
      if(clone&&available.has(id)&&!Object.hasOwn(spec.bones,id))spec.bones[id]=id;
      const name=spec[kind][id]??(clone?spec.prefix+id:id);
      if(destinations.has(name)){
        const error=Error(kind+' 映射重合，'+destinations.get(name)+' 和 '+id+' 都指向 '+name);
        error.at='transfer.'+kind+'.'+id;
        error.hint='请给两个来源分别指定独立的目标';
        throw error;
      }
      destinations.set(name,id);
      if(available.has(name)||clone||kind==='parameters'&&spec.create)continue;
      const skin=kind==='parts'&&template.skins?.find(s=>s.target===id);
      const compatible=skin?rig.skins?.filter(s=>!!s.mesh===!!skin.mesh).map(s=>s.target):null;
      const error=missing(kind,id,name,compatible?.length?compatible:choices);
      if(!spec.allowPartial||kind==='attachments')throw error;
      issues.push(error.message);
    }
  }
  return {items:sources.length,issues};
}
