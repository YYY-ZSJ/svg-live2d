import {setValue,listSplice} from './change-data.mjs';
import {curveValid} from './value-curve.mjs';
export {neutralColor,materialCoefficients,materialTrack,materialSampler} from './material-sampler.mjs';
import {timelineOwner} from './motion-owner.mjs';

const rgb=(color,min,max)=>Array.isArray(color)&&color.length===3&&color.every(n=>Number.isFinite(n)&&n>=min&&n<=max);
const finiteBetween=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const drawables=new Set('g path rect circle ellipse polygon polyline line use text image'.split(' '));
const keyFields=new Set(['at','multiply','add','alpha','curve']);
function checkRecord(model,index,item,parameter,duration) {
  if(!item||typeof item.id!=='string'||!item.id.trim()||!drawables.has(index.get(item.target)?.[0].split(':').at(-1)))throw Error('材质曲线需要 ID 和已有绘图对象');
  const space=parameter?model.rig.parameters[item.parameter]:{min:0,max:duration};
  if(!space||parameter&&!Object.hasOwn(model.rig.parameters,item.parameter)||!parameter&&item.parameter!==undefined)throw Error('材质曲线的参数或时间来源无效');
  if(!Array.isArray(item.keys)||!item.keys.length)throw Error('材质曲线至少需要一个键');
  let previous=-Infinity;
  for(const k of item.keys){
    if(!k||typeof k!=='object'||Array.isArray(k)||Object.keys(k).some(name=>!keyFields.has(name)))throw Error('颜色键包含未知属性');
    if(!finiteBetween(k.at,space.min,space.max)||k.at<=previous)throw Error('颜色键超出范围或没有严格递增');
    if(k.multiply!==undefined&&!rgb(k.multiply,0,4)||k.add!==undefined&&!rgb(k.add,-1,1)||k.alpha!==undefined&&!finiteBetween(k.alpha,0,1))throw Error('RGB 乘数范围 0–4，加色 -1–1，alpha 0–1');
    if(!curveValid(k.curve))throw Error('无效的颜色插值');
    previous=k.at;
  }
}
function ownerOf(model,cmd){
  if(cmd.owner==='parameter')return {owner:model.rig,path:['rig'],parameter:true};
  if(cmd.owner==='clip'&&cmd.clip||cmd.owner==='master')return timelineOwner(model,cmd.owner==='clip'?cmd.clip:null);
  throw Error('请选择参数、主轴或有效片段作为颜色来源');
}
export function validateMaterials(model,index) {
  for(const owner of [model.rig,model.animation,...model.animation.clips??[]]){
    const list=owner.materials??[];
    if(!Array.isArray(list)||new Set(list.map(a=>a?.id)).size!==list.length)throw Error('同一颜色来源不可有重复轨道 ID');
    for(const item of list)checkRecord(model,index,item,owner===model.rig,owner.duration);
  }
}
export function planMaterial(model,index,cmd) {
  const {owner,path,parameter}=ownerOf(model,cmd),list=owner.materials??[],recordPath=[...path,'materials'];
  const id=cmd.id,i=list.findIndex(r=>r.id===id),old=list[i];
  if(cmd.op==='material-remove'){
    if(!old)throw Error('颜色轨道不存在');
    return [listSplice(model,recordPath,i,1)];
  }
  let value;
  if(cmd.op==='material-key'){
    if(!old)throw Error('请先创建颜色轨道');
    if(cmd.value!==null&&(!cmd.value||typeof cmd.value!=='object'||Array.isArray(cmd.value)))throw Error('颜色键需要系数字段或 null');
    const keys=old.keys.filter(k=>k.at!==cmd.at);
    if(cmd.value!==null)keys.push({...cmd.value,at:cmd.at});
    else if(old.keys.length===keys.length)throw Error('所选位置没有颜色键');
    value={...old,keys:keys.sort((a,b)=>a.at-b.at)};
  }else value={...old,...cmd.value,id};
  checkRecord(model,index,value,parameter,owner.duration);
  return [owner.materials?listSplice(model,recordPath,i<0?list.length:i,i<0?0:1,[value]):setValue(model,recordPath,[value])];
}
