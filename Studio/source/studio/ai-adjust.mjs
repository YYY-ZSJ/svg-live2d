// Read a few controls by stable ID. Never send mesh, path or key data back
// just to change one number on an existing modeling object.
import {modelingCollections} from './modeling-check.mjs';
import {fields} from './ai-cues.mjs';
import {checkDetail,detailTable} from './ai-objects.mjs';
import {skinInfluences} from './ai-weights-query.mjs';

const operations=new Map(Object.entries(modelingCollections).map(([op,kind])=>[kind,op+'.set']));
export const modelKinds=[...operations.keys()];

function objects(model,kind,ids){
  const op=operations.get(kind);
  if(!op)throw Error('需要建模类型 kind，可用 '+modelKinds.join(' '));
  if(!Array.isArray(ids)||!ids.length||ids.length>20||ids.some(id=>typeof id!=='string'||!id.trim())||new Set(ids).size!==ids.length)
    throw Error('ids 需要 1 到 20 个不重复的建模对象 ID');
  const items=new Map(model.rig[kind]?.map(item=>[item.id,item]));
  return {op,items};
}

// Short tuples cover ranges, colours and affine coefficients. A variable-sized
// list of vertex indices, keys or members must go through its own editor.
function scalar(v){
  return Number.isFinite(v)||typeof v==='boolean';
}

function readable(value){
  return scalar(value)||typeof value==='string'||Array.isArray(value)&&value.length<=6&&value.every(Number.isFinite);
}

export function findModelValues(model,request){
  const {kind,ids,select,detail=false}=fields(request,['kind','ids','select','detail'],'find');
  checkDetail(detail);
  const {items}=objects(model,kind,ids);
  if(select!==undefined&&(!Array.isArray(select)||!select.length||select.some(k=>typeof k!=='string'||!k.trim())||
     new Set(select).size!==select.length))throw Error('select 需要不重复的字段名单');
  const rows=[],missing=[];
  for(const id of ids){
    const object=items.get(id);
    if(!object){missing.push(id);continue;}
    const properties=Object.keys(object).filter(k=>k!=='id'&&readable(object[k]));
    if(select)for(const key of select)if(key!=='id'&&!properties.includes(key))
      throw Error(kind+' '+id+' 没有可简读的 '+key+'，可选 '+properties.join(' '));
    const names=select??properties;
    const row={id,...Object.fromEntries(names.map(k=>[k,structuredClone(object[k])]))};
    if(kind==='skins'&&detail&&!select)Object.assign(row,skinInfluences(object));
    rows.push(row);
  }
  return {revision:model.revision,total:rows.length,...detail==='table'?detailTable(rows):{items:rows},
    ...missing.length&&{missing}};
}

function adjusted(object,set){
  const changes=Object.keys(set??{});
  if(!changes.length||typeof set!=='object'||Array.isArray(set))throw Error('set 需要已有数值或开关');
  for(const key of changes){
    const before=object[key],after=set[key];
    if(!Object.hasOwn(object,key)||!scalar(before)||!scalar(after)||typeof before!==typeof after)
      throw Error('只能修改已有数字或开关 '+object.id+'.'+key+'，引用、向量和关键形请用对应命令');
  }
  return {...object,...set};
}

export function planAdjust(model,request,emit){
  const groups=Array.isArray(request)?request:[request],seen=new Set();
  if(!groups.length)throw Error('adjust 需要至少一组调整');
  for(const [i,group] of groups.entries()){
    const at='adjust['+i+']';
    try{
      const {kind,ids,set}=fields(group,['kind','ids','set'],at);
      const {op,items}=objects(model,kind,ids);
      for(const id of ids){
        const source=items.get(id);
        if(!source)throw Error('找不到 '+kind+' '+id);
        if(seen.has(source))throw Error('请将 '+kind+' '+id+' 的改动合并到一个 set');
        seen.add(source);
        emit({op,value:adjusted(source,set)},at+' '+id);
      }
    }catch(error){error.at??=at;throw error;}
  }
}
