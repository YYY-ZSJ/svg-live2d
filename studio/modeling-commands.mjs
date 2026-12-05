import {setValue,listSplice} from './change-data.mjs';
import {automaticWeights} from './skeleton.mjs';
import {at,unit} from './geometry.mjs';
import {regularCage} from './keyforms.mjs';
import {modelingCollections,validateModeling} from './modeling-check.mjs';

function makeAutoSkin(model,value,cmd) {
  const {bounds,cols=2,rows=2,localToRoot=unit,bones,influences=4,falloff=2}=cmd;
  if (!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[2]<=0||bounds[3]<=0) throw Error('自动权重需要源局部边界 [x,y,w,h]');
  if (![cols,rows].every(n=>Number.isInteger(n)&&n>=1&&n<=32)) throw Error('网格每轴支持 1 到 32 个单元');
  if (!Array.isArray(localToRoot)||localToRoot.length!==6||!localToRoot.every(Number.isFinite)||Math.abs(localToRoot[0]*localToRoot[3]-localToRoot[1]*localToRoot[2])<1e-9) throw Error('局部到静止 SVG 的矩阵无效');
  if (!(Number.isInteger(influences)&&influences>=1&&Number.isFinite(falloff)&&falloff>0)) throw Error('自动权重衰减或最大骨数无效');
  if (bones!=null&&(!Array.isArray(bones)||!bones.every(id=>(model.rig.bones??[]).some(b=>b.id===id)))) throw Error('自动权重候选骨骼不存在');
  const mesh=regularCage(...bounds,cols,rows);
  const vertexWeights=automaticWeights(model.rig.bones??[],mesh.vertices.map(p=>at(localToRoot,p)),{bones,influences,falloff});
  return {...value,mesh,vertexWeights};
}

export function planModeling(model,index,cmd) {
  const [name,action,...extra]=String(cmd.op).split('.'),collection=modelingCollections[name];
  if (!Object.hasOwn(modelingCollections,name)) return null;
  if (extra.length) throw Error('建模命令名无效');
  const path=['rig',collection],old=model.rig[collection]??[],list=[...old];
  const id=cmd.id??cmd.value?.id;
  if (typeof id!=='string'||!id.length) throw Error('建模操作需要稳定 ID');
  const i=list.findIndex(e=>e.id===id);
  let value;
  if (action==='set'||(name==='skin'&&action==='auto')) {
    if (!cmd.value||typeof cmd.value!=='object'||Array.isArray(cmd.value)||(cmd.value.id!=null&&cmd.value.id!==id)) throw Error('建模条目需要一致的 ID 和配置');
    value={...structuredClone(cmd.value),id};
    if (action==='auto') value=makeAutoSkin(model,value,cmd);
  } else {
    if (i<0) throw Error('找不到建模条目 '+id);
    if (action==='remove') value=null;
    else if (name==='slot'&&action==='select') value={...old[i],active:cmd.choice};
    else if (name==='form'&&action==='key') {
      if (!Array.isArray(cmd.at)) throw Error('需要指定关键形状格点');
      const keys=old[i].keys.filter(k=>k.at.join(',')!==cmd.at.join(','));
      if (cmd.value!=null) keys.push({at:cmd.at,value:cmd.value}); value={...old[i],keys};
    } else throw Error('未知建模命令 '+cmd.op);
  }
  list.splice(i<0?list.length:i,i<0?0:1,...(value==null?[]:[value]));
  validateModeling({...model.rig,[collection]:list},index);
  if (!Object.hasOwn(model.rig,collection)) return [setValue(model,path,list)];
  return [listSplice(model,path,i<0?old.length:i,i<0?0:1,value==null?[]:[value])];
}
