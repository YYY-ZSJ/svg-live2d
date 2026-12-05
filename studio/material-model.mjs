import {setValue,listSplice} from './change-data.mjs';
import {sampleTrack} from './value-curve.mjs';
import {layerPlacement} from './motion-runtime.mjs';
import {timelineOwner} from './motion-owner.mjs';

const rgb=(color,min,max)=>Array.isArray(color)&&color.length===3&&color.every(n=>Number.isFinite(n)&&n>=min&&n<=max);
const finiteBetween=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const drawables=new Set('g path rect circle ellipse polygon polyline line use text image'.split(' '));
const keyFields=new Set(['at','multiply','add','alpha','curve']);
export const neutralColor=Object.freeze([1,1,1,0,0,0,1]);
export const materialCoefficients=k=>[...(k.multiply??[1,1,1]),...(k.add??[0,0,0]),k.alpha??1];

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
    if(k.curve!==undefined&&!['linear','step','smooth'].includes(k.curve)&&!(Array.isArray(k.curve)&&k.curve.length===4&&k.curve.every(v=>finiteBetween(v,0,1))))throw Error('无效的颜色插值');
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

const mix=(a,b,w)=>a.map((v,i)=>v+w*(b[i]-v));
// Composition is authored order. Clamp color channels once in the SVG filter.
function then(a,b) {
  return [a[0]*b[0],a[1]*b[1],a[2]*b[2],a[3]*b[0]+b[3],a[4]*b[1]+b[4],a[5]*b[2]+b[5],a[6]*b[6]];
}
function compile(records=[]) {
  return records.map(r=>{
    const coeff=r.keys.map(materialCoefficients),ramp=r.keys.map((k,i)=>[k.at,i,k.curve??'linear']);
    return {target:r.target,parameter:r.parameter,at(v){
      const u=sampleTrack(ramp,v,'linear'),i=Math.floor(u);
      return i===u?coeff[i]:mix(coeff[i],coeff[i+1],u-i);
    }};
  });
}
function group(records,t,pose) {
  const result=new Map();
  for(const record of records){
    const v=record.at(pose?pose[record.parameter]:t),prior=result.get(record.target);
    result.set(record.target,prior?then(prior,v):v);
  }
  return result;
}
export function materialSampler(model) {
  const {rig,animation:a}=model,param=compile(rig.materials),master=compile(a.materials);
  const clips=new Map((a.clips??[]).filter(c=>c.materials?.length).map(c=>[c.id,{clip:c,records:compile(c.materials)}]));
  return (pose,context={})=>{
    const result=group(param,0,pose);
    if(!context.animation||!Number.isFinite(context.time))return result;
    const t=context.time,motion=group(master,t);
    for(const layer of a.layers??[]){
      const source=clips.get(layer.clip);if(!source)continue;
      const placed=layerPlacement(layer,source.clip,t,a.duration);if(!placed)continue;
      for(const [target,value] of group(source.records,placed.local)){
        const prior=motion.get(target)??neutralColor;
        motion.set(target,layer.mode==='add'?then(prior,mix(neutralColor,value,placed.weight)):mix(prior,value,placed.weight));
      }
    }
    for(const [target,v] of motion)result.set(target,then(result.get(target)??neutralColor,v));
    return result;
  };
}
