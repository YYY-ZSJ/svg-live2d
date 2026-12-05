import {setValue,listSplice} from './change-data.mjs';
import {automaticWeights,reparentBone} from './skeleton.mjs';
import {applyAutoWeights,brushWeights,lockWeights,protectLocks,weightAt} from './skin-weights.mjs';
import {checkOutfits} from './modeling-outfits.mjs';
import {at,unit} from './geometry.mjs';
import {regularCage} from './keyforms.mjs';
import {modelingCollections,validateModeling} from './modeling-check.mjs';
import {prepareCurve} from './modeling-curve-fit.mjs';

function checkBounds(bounds) {
  if (!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[2]<=0||bounds[3]<=0) throw Error('自动权重需要源局部边界 [x,y,w,h]');
}
function weightsFor(model,vertices,cmd) {
  const {localToRoot=unit,bones,influences=4,falloff=2}=cmd;
  if (!Array.isArray(localToRoot)||localToRoot.length!==6||!localToRoot.every(Number.isFinite)||Math.abs(localToRoot[0]*localToRoot[3]-localToRoot[1]*localToRoot[2])<1e-9) throw Error('局部到静止 SVG 的矩阵无效');
  if (!(Number.isInteger(influences)&&influences>=1&&Number.isFinite(falloff)&&falloff>0)) throw Error('自动权重衰减或最大骨数无效');
  if (bones!=null&&(!Array.isArray(bones)||!bones.every(id=>(model.rig.bones??[]).some(b=>b.id===id)))) throw Error('自动权重候选骨骼不存在');
  return automaticWeights(model.rig.bones??[],vertices.map(p=>at(localToRoot,p)),{bones,influences,falloff});
}
function makeAutoSkin(model,value,cmd) {
  const {bounds,cols=2,rows=2}=cmd;checkBounds(bounds);
  if (![cols,rows].every(n=>Number.isInteger(n)&&n>=1&&n<=32)) throw Error('网格每轴支持 1 到 32 个单元');
  const mesh=regularCage(...bounds,cols,rows);
  return {...value,mesh,vertexWeights:weightsFor(model,mesh.vertices,cmd)};
}
function rebindSkin(model,skin,cmd) {
  if (!skin.mesh) throw Error('只有已有网格可重新绑定');
  let mesh=skin.mesh;
  if (cmd.bounds) {
    checkBounds(cmd.bounds);
    const xs=mesh.vertices.map(p=>p[0]),ys=mesh.vertices.map(p=>p[1]);
    const left=Math.min(...xs),top=Math.min(...ys),w=Math.max(...xs)-left,h=Math.max(...ys)-top;
    const [x,y,width,height]=cmd.bounds;
    mesh={...mesh,vertices:mesh.vertices.map(([a,b])=>[x+(a-left)*width/w,y+(b-top)*height/h])};
  }
  if (!cmd.bounds&&!cmd.reweight) throw Error('请指定新边界或重新计算权重');
  return cmd.reweight?{...skin,mesh,vertexWeights:applyAutoWeights(skin,weightsFor(model,mesh.vertices,cmd))}:{...skin,mesh};
}

export function planModeling(model,index,cmd) {
  const [name,action,...extra]=String(cmd.op).split('.'),collection=modelingCollections[name];
  if (!Object.hasOwn(modelingCollections,name)) return null;
  if (extra.length) throw Error('建模命令名无效');
  const path=['rig',collection],old=model.rig[collection]??[],list=[...old];
  if(name==='outfit'&&action==='use'){
    checkOutfits({...model.rig,outfitStack:cmd.ids});
    if(!Array.isArray(cmd.ids))throw Error('套装穿戴顺序需要数组');
    return [setValue(model,['rig','outfitStack'],cmd.ids)];
  }
  const id=cmd.id??cmd.value?.id;
  if (typeof id!=='string'||!id.length) throw Error('建模操作需要稳定 ID');
  const i=list.findIndex(e=>e.id===id);
  if(name==='skin'&&['weight','brush','lock'].includes(action)&&!(model.rig.bones??[]).some(b=>b.id===cmd.bone))throw Error('权重引用的骨骼不存在 '+cmd.bone);
  if(name==='constraint'&&action==='move'){
    if(i<0||!Number.isSafeInteger(cmd.index)||cmd.index<0||cmd.index>=list.length)throw Error('约束排序位置不存在');
    const first=Math.min(i,cmd.index),count=Math.abs(i-cmd.index)+1;
    const [item]=list.splice(i,1);list.splice(cmd.index,0,item);
    return [listSplice(model,path,first,count,list.slice(first,first+count))];
  }
  let value;
  if (action==='set'||(name==='skin'&&action==='auto')||(name==='curve'&&action==='fromSpine')) {
    if (!cmd.value||typeof cmd.value!=='object'||Array.isArray(cmd.value)||(cmd.value.id!=null&&cmd.value.id!==id)) throw Error('建模条目需要一致的 ID 和配置');
    value={...structuredClone(cmd.value),id};
    if (action==='auto') value=makeAutoSkin(model,value,cmd);
    if (name==='curve'&&(action==='fromSpine'||cmd.fit)) value=prepareCurve(model,index,cmd,value);
  } else {
    if (i<0) throw Error('找不到建模条目 '+id);
    if (action==='remove') value=null;
    else if(name==='skeleton'&&action==='reparent')value=reparentBone(old,id,cmd.parent,cmd.keepWorld??true);
    else if (name==='skin'&&action==='rebind') value=rebindSkin(model,old[i],cmd);
    else if (name==='skin'&&action==='weight') value=weightAt(old[i],cmd);
    else if (name==='skin'&&action==='brush') value=brushWeights(old[i],cmd);
    else if (name==='skin'&&action==='lock') value=lockWeights(old[i],cmd);
    else if (name==='slot'&&action==='select') value={...old[i],active:cmd.choice};
    else if (name==='form'&&action==='key') {
      if (!Array.isArray(cmd.at)) throw Error('需要指定关键形状格点');
      const keys=old[i].keys.filter(k=>k.at.join(',')!==cmd.at.join(','));
      if (cmd.value!=null) keys.push({at:cmd.at,value:cmd.value}); value={...old[i],keys};
    } else throw Error('未知建模命令 '+cmd.op);
  }
  if(name==='skin'&&i>=0&&value&&action!=='lock')protectLocks(old[i],value);
  list.splice(i<0?list.length:i,i<0?0:1,...(value==null?[]:[value]));
  const rig={...model.rig,[collection]:list},changes=[];
  if(name==='outfit'&&action==='remove'&&rig.outfitStack?.includes(id)){
    rig.outfitStack=rig.outfitStack.filter(item=>item!==id);changes.push(setValue(model,['rig','outfitStack'],rig.outfitStack));
  }
  validateModeling(rig,index);
  if (!Object.hasOwn(model.rig,collection)) return [setValue(model,path,list)];
  return [...changes,listSplice(model,path,i<0?old.length:i,i<0?0:1,value==null?[]:[value])];
}
