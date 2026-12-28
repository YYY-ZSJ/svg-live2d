import {residuals} from './skin-influences.mjs';
import {unit} from './geometry.mjs';
import {externalId} from './interop-spine-tracks.mjs';
import {readRows,writeRows,weightedCenter} from './interop-spine-mesh.mjs';

export const geometric=part=>['point','boundingbox','clipping','path'].includes(part.type);
export const markerId=(slot,key)=>externalId('SpineMarker',slot,key);
const localSpace=()=>({from:unit,to:unit});

// A geometry-only attachment owns an empty SVG group so a slot can still switch
// between it and a drawing. All coordinates live in the editable native attachment.
function boundarySkin(a){
  const skin={id:a.id,target:a.id,mesh:{vertices:a.points}};
  if(a.weights){skin.vertexWeights=a.weights;skin.bindOffsets=a.bindOffsets;}
  else skin.weights={[a.bone]:1};
  return skin;
}

export function readGeometry(info,r,context,external,losses){
  const {slot,key,bone,target}=info,when={slot,choice:key},id=externalId('SpineShape',slot,key);
  if(r.type==='path'){
    const path=context.paths.get(slot);
    if(!path||path.mesh.skinName!==external.skinName||path.mesh.attachment!==external.attachment)
      throw Error('未绑定到可迁移的导向约束');
    return {mesh:path.mesh,record:{...info,...path.record},command:{op:'create',id:target,tag:'g'}};
  }
  const region=Object.fromEntries(['type','color','name','end'].filter(k=>r[k]!=null).map(k=>[k,r[k]]));
  const record={...info,...external,region,geometryId:id};
  const part={record,command:{op:'create',id:target,tag:'g'}};
  if(r.type==='point'){
    const {x=0,y=0,rotation=0}=r;
    if(![x,y,rotation].every(Number.isFinite))throw Error('挂点位置或方向无效');
    part.geometry={id,kind:'point',bone,point:[x,-y],angle:-rotation,when};
    return part;
  }
  const weighted=r.vertices?.length!==2*r.vertexCount;
  const space=weighted?context.space(null):localSpace;
  const {rows}=readRows(r.vertices,r.vertexCount,bone,context.names,space);
  const points=rows.map(row=>weightedCenter(row.ids,row.points,row.weights));
  const geometry=part.geometry={id,kind:'bounds',points,when};
  if(weighted){
    geometry.space='bind';geometry.weights=rows.map(row=>row.weights);
    const offsets=rows.map((row,i)=>residuals(row.ids,row.points,points[i]));
    if(offsets.some(r=>Object.keys(r).length))geometry.bindOffsets=offsets;
    if(geometry.weights.some(row=>Math.abs(Object.values(row).reduce((s,w)=>s+w,0)-1)>1e-5))
      losses.push(slot+'/'+key+' 边界权重已归一化');
    record.influenceOrder=rows.map(r=>r.ids);
  }else geometry.bone=bone;
  part.mesh={...external,slot,kind:'bounds',skin:boundarySkin(geometry),space,rows:rows.map(row=>row.ids)};
  if(r.type==='clipping')record.cutId=externalId('SpineClipShape',slot,key);
  return part;
}

export function geometryCommands(parts,order,losses){
  const commands=parts.geometry.map(value=>({op:'attachment.set',value}));
  for(const r of parts.regions){
    if(!r.cutId)continue;
    const {slot,region:{end},key}=r;
    const value={id:r.cutId,kind:'clip',bounds:r.geometryId,startSlot:slot,when:{slot,choice:key}};
    if(order)value.order=order.id;
    if(end==null||end===slot)value.throughEnd=true;
    else if(parts.native.some(s=>s.record.id===end))value.endSlot=end;
    else {losses.push(slot+'/'+key+' 缺少结束槽，仅保留边界');continue;}
    commands.push({op:'attachment.set',value});
  }
  return commands;
}

function sameChoice(a,r){
  return a?.when?.slot===r.slot&&a.when.choice===r.key;
}

export function writeGeometry(rig,prior,context){
  const a=rig.attachments?.find(a=>a.id===prior.geometryId),data={...prior.region};
  if(!sameChoice(a,prior))throw Error('附件已删除或更改启用条件');
  const bone=a.bone??prior.bone;
  if(!context.indices.has(bone))throw Error('挂点或边界没有对应骨');
  if(data.type==='point'){
    if(a.kind!=='point'||!a.bone)throw Error('点附件需要槽位骨');
    return {data:{...data,x:a.point[0],y:-a.point[1],rotation:-(a.angle??0)},bone};
  }
  if(a.kind!=='bounds'||!a.bone&&!a.weights)throw Error('边界缺少骨骼或顶点权重');
  if(prior.cutId){
    const clip=rig.attachments?.find(c=>c.id===prior.cutId);
    if(!sameChoice(clip,prior)||clip.bounds!==a.id||clip.startSlot!==prior.slot||clip.inverse)
      throw Error('裁剪起始槽、边界或启用条件改变，Spine 4.2 不支持反向裁剪');
    if(clip.throughEnd){if(data.end!=null)data.end=prior.slot;}
    else data.end=clip.endSlot;
  }
  data.vertexCount=a.points.length;
  const space=a.space==='bind'?context.space(null):localSpace,order=a.points.map((_,i)=>i);
  const mesh=writeRows(boundarySkin(a),bone,prior.influenceOrder,context,{data,order,space});
  return {data,bone,mesh:{...mesh,kind:'bounds',skinName:prior.skinName,slot:prior.slot,attachment:prior.attachment}};
}
