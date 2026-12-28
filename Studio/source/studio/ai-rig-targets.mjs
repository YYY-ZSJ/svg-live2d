import {fields} from './ai-cues.mjs';
import {layoutGeometry,localGeometry} from './vector-layout-geometry.mjs';

function targetRow(value,i){
  const row=typeof value==='string'?{id:value}:value,where='rig.targets['+i+']';
  fields(row,row?.bone!==undefined?['id','bone']:['id','grid','bones','influences','falloff','bounds','guard'],where);
  if(typeof row.id!=='string'||!row.id.trim())throw Error(where+' 需要 SVG 部件 id');
  return row;
}

export function measureRigParts(session,targets){
  const {model,index}=session,ids=targets.map(t=>t.id);
  const {entries}=layoutGeometry(model,index,{ids,measure:false});
  const measure=[];
  for(const item of targets){
    const entry=entries.get(item.id);
    if(!entry?.matrix||entry.error)throw Error(item.id+' · '+(entry?.error??'找不到静止 SVG 对象。同批新增请放顶层 create，ops 在 rig 后执行'));
    for(let a=entry.ancestor;a;a=a.ancestor)if(ids.includes(a.id))
      throw Error(item.id+' 已包含在 '+a.id+' 内，请只绑定一层');
    if(!item.bounds&&!item.bone)measure.push(item.id);
  }
  return {entries,measured:localGeometry(model,index,measure)};
}

export function bindingMargin([x,y,r,b]){return Math.max(1,Math.max(r-x,b-y)*.04);}

export function boundsFor(item,measured,padded=true){
  if(item.bounds)return item.bounds;
  const row=measured.get(item.id);
  if(!row?.bounds||row.error)throw Error(item.id+' 需要局部 bounds [x,y,宽,高]，'+(row?.error??'无法测量轮廓'));
  const [x,y,r,b]=row.bounds;
  const pad=padded?bindingMargin(row.bounds):0;
  return [x-pad,y-pad,r-x+2*pad,b-y+2*pad];
}

function autoSkin(row,options,bones,value,root,measured){
  const bounds=boundsFor(row,measured),wide=bounds[2]>=bounds[3];
  const grid=row.grid??(wide?[6,3]:[3,6]);
  if(!Array.isArray(grid)||grid.length!==2)throw Error(row.id+' 的 grid 需要 [列数,行数]');
  const guard=row.guard??options.guard??true;
  if(typeof guard!=='boolean')fields(guard,['minRatio','pins','joint'],row.id+'.guard');
  if(guard)value.foldGuard=guard===true?{}:guard;
  const [cols,rows]=grid;
  return {op:'skin.auto',id:value.id,value,bounds,cols,rows,localToRoot:root,
    bones:row.bones??bones,influences:row.influences,falloff:row.falloff};
}

export function rigTargets(session,options,bones,emit,locations){
  if(!Array.isArray(options.targets)||!options.targets.length)throw Error('rig.targets 需要一个或多个 SVG 部件');
  const targets=options.targets.map(targetRow),{rig}=session.model;
  if(new Set(targets.map(t=>t.id)).size!==targets.length)throw Error('rig.targets 包含重复部件');
  const {entries,measured}=measureRigParts(session,targets);
  const bound=[...rig.skins??[],...rig.meshLinks??[],...rig.curves??[]];
  return targets.map((row,i)=>{
    const id=(options.id??row.bone)+'.'+row.id,root=entries.get(row.id).matrix;
    if(bound.some(s=>s.target===row.id||s.id===id))throw Error(row.id+' 已绑定或蒙皮 ID 重复，保留现有绑定');
    const value={id,target:row.id};
    let command;
    if(row.bone!==undefined){
      if(typeof row.bone!=='string'||!row.bone)throw Error(row.id+' 需要刚性骨骼 ID');
      command={op:'skin.set',id,value:{...value,weights:{[row.bone]:1}}};
    }else command=autoSkin(row,options,bones,value,root,measured);
    emit(command,locations?.[i]??'rig.targets['+i+']');
    return row.id;
  });
}
