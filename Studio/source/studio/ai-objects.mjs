import {indexTree} from './document-read.mjs';
import {layoutGeometry,unionBounds} from './vector-layout-geometry.mjs';
import {boxFilter,selectionInBox} from './vector-selection.mjs';
import {editableStyles,declarations} from './vector-style.mjs';

const shortValue=str=>str.length<=96?str:str.slice(0,92)+'…';

export function checkLayerIds(ids){
  if(!Array.isArray(ids)||!ids.length||ids.length>20||ids.some(id=>typeof id!=='string'||!id.trim())||new Set(ids).size!==ids.length)
    throw Error('ids 需要 1 到 20 个不重复的 SVG 图层 ID');
}

function declared(attrs){
  const values={};
  for(const key of editableStyles)if(typeof attrs[key]==='string')values[key]=shortValue(attrs[key]);
  for(const {name,value} of declarations(attrs.style??'')){
    if(editableStyles.includes(name))values[name]=shortValue(value);
  }
  return Object.keys(values).length?values:undefined;
}

function attachments(rig){
  const byId=new Map();
  function link(id,kind,ref){
    if(!id||!ref)return;
    if(!byId.has(id))byId.set(id,[]);
    byId.get(id).push([kind,ref]);
  }
  for(const kind of ['skins','forms','outlines','curves','strands','physics']){
    for(const r of rig[kind]??[])link(r.target,kind,r.id??r.parameter??r.target);
  }
  for(const kind of ['surfaces','deformers']){
    for(const r of rig[kind]??[])for(const id of r.targets)link(id,kind,r.id);
  }
  for(const eye of rig.eyes){
    for(const [part,ids] of Object.entries(eye.members??{})){
      for(const id of ids)link(id,part,eye.parameter);
    }
  }
  return byId;
}

export function checkedRegion(region){
  if(!Array.isArray(region)||region.length!==4||!region.every(Number.isFinite)||region[2]<=0||region[3]<=0)
    throw Error('region 需要 [x,y,宽,高]，宽高须为正值');
  return region;
}

export function reviewRegion(model,{region,focus,padding}){
  if(focus===undefined){
    if(padding!==undefined)throw Error('padding 需要配合 focus 使用');
    return region===undefined?model.view:checkedRegion(region);
  }
  if(region!==undefined)throw Error('focus 和 region 请只选一种');
  const ids=Array.isArray(focus)?focus:[focus];
  if(!ids.length||ids.some(id=>typeof id!=='string'||!id))throw Error('focus 需要原画 ID 或非空 ID 列表');
  const {entries}=layoutGeometry(model,indexTree(model.source.svg),{ids});
  const [x,y,r,b]=unionBounds(ids.map(id=>{
    const item=entries.get(id);
    if(!item?.bounds||item.error)throw Error('focus 无法测量 '+id+'。'+(item?.error??'请核对 ID，或改用 region'));
    return item.bounds;
  }));
  const pad=padding===undefined?Math.max(r-x,b-y)*.2:padding;
  if(!Number.isFinite(pad)||pad<0)throw Error('padding 需要非负原画单位');
  return checkedRegion([x-pad,y-pad,r-x+pad*2,b-y+pad*2]);
}

export function regionObjects(model,region,inside,includeGroups=false){
  const [x,y,w,h]=checkedRegion(region);
  const scene=layoutGeometry(model,indexTree(model.source.svg),{includeUnnamed:true});
  const rect=[x,y,x+w,y+h],mode=inside?'contains':'intersects';
  const ids=new Set(selectionInBox(scene,rect,mode));
  const groups=new Set(),match=boxFilter(rect,mode);
  if(includeGroups)for(const item of scene.entries.values()){
    if(item.group&&match(item.bounds))ids.add(item.id);
  }
  for(const item of scene.unnamed){
    if(!match(item.bounds))continue;
    let owner=item.ancestor;
    while(owner&&!owner.id)owner=owner.ancestor;
    if(!scene.entries.has(owner?.id)||inside&&!match(owner.bounds))continue;
    ids.add(owner.id);groups.add(owner.id);
  }
  const missed=[...scene.entries.values(),...scene.unnamed].filter(row=>row.error);
  const unresolved=missed.length?{count:missed.length,id:missed[0].id,error:missed[0].error}:undefined;
  return {scene,ids,groups,unresolved};
}

export function describeObjects(model,items,measured){
  const rows=items.filter(r=>r.kind==='nodes');
  if(!rows.length)return;
  const index=indexTree(model.source.svg),links=attachments(model.rig);
  const {entries}=measured??layoutGeometry(model,index,{ids:rows.map(r=>r.id)});
  for(const row of rows){
    const item=entries.get(row.id);
    row.declared=declared(index.get(row.id)[1]);
    if(!item){row.unmeasured='隐藏对象、定义或父级不可测';continue;}
    row.parent=item.ancestor?.id;
    if(item.error)row.unmeasured=item.error;
    if(item.bounds){
      const [x,y,r,b]=item.bounds;
      row.region=[x,y,r-x,b-y].map(n=>+n.toFixed(4));
    }
    const refs=[];
    for(let p=item;p;p=p.ancestor)for(const pair of links.get(p.id)??[])refs.push([...pair,p.id]);
    if(refs.length)row.bindings=refs.slice(0,6);
    if(refs.length>6)row.bindingCount=refs.length;
  }
}

// Only share fields identical across the entire page.
// Each page remains independently readable, including slices with unnamed children.
export function detailTable(items){
  const cols=['id'],common={};
  const names=new Set(items.flatMap(row=>Object.keys(row).filter(k=>row[k]!==undefined)));
  names.delete('id');
  for(const key of names){
    const value=items[0][key],text=JSON.stringify(value);
    if(items.length>1&&items.every(row=>JSON.stringify(row[key])===text))common[key]=value;
    else cols.push(key);
  }
  return {cols,rows:items.map(row=>cols.map(key=>row[key]??null)),
    ...Object.keys(common).length&&{common}};
}

export function checkDetail(detail){
  if(typeof detail!=='boolean'&&detail!=='table')throw Error('detail 需要布尔值或 table');
}
