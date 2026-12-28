import {at,invert,mul,surfaceMatrix,unit} from './geometry.mjs';
import {formValue} from './form-projection.mjs';
import {buildKeyform} from './keyforms.mjs';
import {generateCorners} from './form-corners.mjs';
import {gridSkin} from './material-grid.mjs';
import {jawOffsets,jawAreaBound} from './face-jaw.mjs';
import {validParamId} from './parameter-id.mjs';

// Depth is relative to half the width of the face. The oval retains its silhouette.
export const faceParts={
  face:{label:'脸廓',depth:.22,curve:0},
  jaw:{label:'下颌',depth:.64,curve:0},
  eye:{label:'眼组',depth:.67,curve:.52},
  brow:{label:'眉',depth:.7,curve:.48},
  cheek:{label:'颊',depth:.56,curve:.48},
  mouth:{label:'口组',depth:.78,curve:.36},
  nose:{label:'鼻',depth:.94,curve:.16},
  ear:{label:'耳',depth:.02,curve:-.15},
  fringe:{label:'前发',depth:.5,curve:.12},
  side:{label:'侧发',depth:.42,curve:.26},
  back:{label:'后发',depth:-.2,curve:0},
  trim:{label:'配饰',depth:.55,curve:.24}
};
const poses=[[0,0],[-1,0],[1,0],[0,-1],[0,1]];
export const faceDefaults={group:'faceXY',yaw:'yaw',pitch:'pitch',horizontal:24,vertical:15};
const limit=x=>Math.max(-1,Math.min(x,1));

function faceSpace({center,localToRoot:m,size:[w,h]},origin){
  const rx=(Math.abs(m[0])*w+Math.abs(m[2])*h)/2,ry=(Math.abs(m[1])*w+Math.abs(m[3])*h)/2;
  if(!(rx>0&&ry>0))throw Error('脸廓需要非空的原画边界');
  if(origin!=null&&(!Array.isArray(origin)||origin.length!==2||!origin.every(Number.isFinite)))throw Error('请用画幅坐标指定转头中心');
  return {rx,ry,center:at(m,center),camera:{yaw:'x',pitch:'y',origin:origin??at(m,center),focal:rx*8}};
}

function planeAt({role,depth},center,{rx,ry,camera},{horizontal,vertical},[u,v]){
  const [x,y]=camera.origin,curve=faceParts[role].curve;
  const slope=[-curve*limit((center[0]-x)/rx),-curve*limit((center[1]-y)/ry)];
  const full=surfaceMatrix(camera,{center,depth:depth*rx,slope},{x:u*horizontal,y:-v*vertical});
  if(role!=='face')return full;
  const [a,b]=at(full,center);
  return [1,0,0,1,a-center[0],b-center[1]];
}

function axialKeys(part,measurement,axes,pivot,parent,space,options){
  const {localToRoot:root,center}=measurement,world=at(root,center),inverse=invert(root);
  const keys=poses.map((p,i)=>{
    const atKey=axes.map((axis,j)=>axis.keys[p[j]+1]);
    if(!i)return {at:atKey,value:{},generated:true};
    const projection=planeAt(part,world,space,options,p),inherited=parent?.[i]??unit;
    const toLocal=invert(mul(inherited,root));
    if(part.mesh){
      const base=planeAt(space.face,space.center,space,options,p);
      const offsets=jawOffsets(part.mesh,root,toLocal,space,base,projection);
      return {at:atKey,value:{offsets},generated:true};
    }
    return {at:atKey,value:formValue(mul(toLocal,mul(projection,root)),pivot),generated:true};
  });
  const sample=buildKeyform({keys,axes,pivot});
  const worldMotion=keys.map((key,i)=>{
    const pose=Object.fromEntries(axes.map((axis,j)=>[axis.parameter,key.at[j]]));
    return mul(parent?.[i]??unit,mul(root,mul(sample(pose).matrix,inverse)));
  });
  return {keys,worldMotion};
}

function parameterAxes(model,{yaw,pitch},commands){
  if(yaw===pitch||![yaw,pitch].every(validParamId))throw Error('请指定两个不同的转头参数');
  return [yaw,pitch].map((parameter,i)=>{
    const p=model.rig.parameters[parameter]??{min:-1,max:1,default:0,label:i?'头部俯仰':'头部左右'};
    const center=p.default??0;
    if(!(p.min<center&&center<p.max)||p.repeat)throw Error('转头参数需要中间的正面值和非循环范围 '+parameter);
    if(!Object.hasOwn(model.rig.parameters,parameter))commands.push({op:'param.set',id:parameter,value:p});
    return {parameter,keys:[p.min,center,p.max]};
  });
}

function matchAxes(old,axes){
  return old.axes.length===axes.length&&old.axes.every((a,i)=>
    !a.influence&&!a.repeat&&a.parameter===axes[i].parameter&&a.keys.join()===axes[i].keys.join());
}

function assignParts(model,parts,measurements,axes,group){
  const targets=new Set(),forms=model.rig.forms??[];
  for(const {target,role,depth} of parts){
    if(!measurements.has(target)||targets.has(target))throw Error('绘图对象缺失或重复 '+target);
    if(!Object.hasOwn(faceParts,role)||!Number.isFinite(depth)||Math.abs(depth)>2)throw Error('部位或深度无效 '+target);
    targets.add(target);
  }
  for(const f of forms){
    if(f.face?.group===group&&!targets.has(f.target))throw Error('请先单独移除不再需要的关键形 '+f.id);
    if(f.face?.group!==group&&targets.has(f.target)&&f.axes.some(a=>axes.some(b=>b.parameter===a.parameter)))
      throw Error('已有同轴关键形，请避免重复转头 '+f.id);
  }
  if(parts.filter(p=>p.role==='face').length!==1)throw Error('请指定唯一的脸廓作为视差基准');
  return parts.map(p=>{
    const old=forms.find(f=>f.target===p.target&&f.face?.group===group);
    if(old&&!matchAxes(old,axes))throw Error('原关键形参数轴已改变，请先单独处理 '+old.id);
    const id=old?.id??group+'-'+p.target,measurement=measurements.get(p.target);
    if(!old&&forms.some(f=>f.id===id))throw Error('关键形 ID 冲突 '+id);
    return {...p,id,measurement,old,parent:measurement.ancestors.find(a=>targets.has(a))};
  }).sort((a,b)=>a.measurement.ancestors.length-b.measurement.ancestors.length);
}

export function facePlan(model,parts,measurements,settings={},reset){
  const options={...faceDefaults,...settings},commands=[];
  const {group,horizontal,vertical,origin}=options;
  if(!validParamId(group)||![horizontal,vertical].every(a=>Number.isFinite(a)&&Math.abs(a)>0&&Math.abs(a)<=45))
    throw Error('请指定绑定组 ID 和 ±45° 以内的非零角度');
  const axes=parameterAxes(model,options,commands);
  const rows=assignParts(model,parts,measurements,axes,group);
  const skull=rows.find(p=>p.role==='face'),space={...faceSpace(skull.measurement,origin),face:skull};
  const motions=new Map(),report=[];
  for(const part of rows){
    const {id,target,measurement,old,role,depth,parent}=part,pivot=old?.pivot??measurement.center;
    if(role==='jaw'){
      if(rows.some(row=>row.parent===target))throw Error('请将下颌指定到独立脸部底稿，五官放在同级');
      const skin=gridSkin(model.rig,target,measurement.bounds,6,6);
      if(!model.rig.skins?.includes(skin))commands.push({op:'skin.set',value:skin});
      part.mesh=skin.mesh;
    }
    const {keys,worldMotion}=axialKeys(part,measurement,axes,pivot,motions.get(parent),space,options);
    motions.set(target,worldMotion);
    const kept=old?.keys.filter(k=>k.locked||!k.generated&&!(reset?.id===id&&reset.at.join()===k.at.join()))??[];
    const auto=keys.filter(k=>!kept.some(item=>item.at.join()===k.at.join()));
    const face={group,role,depth};
    if(role==='face')Object.assign(face,{horizontal,vertical,...origin&&{origin}});
    const value=generateCorners({...old,id,target,axes,pivot,face,keys:[...auto,...kept]});
    if(value.keys.some(k=>k.generated&&!k.locked&&k.value.scale?.some(v=>v<=0)))throw Error('部件可能翻面，请调低角度或检查坐标 '+target);
    const bound=part.mesh?jawAreaBound(part.mesh,value):undefined;
    if(bound!==undefined&&!(bound>0))throw Error('无法确认下颌网格始终为正面积，请降低角度或深度 '+target);
    commands.push({op:'form.set',value});
    report.push({target,id,parent,kept:kept.length,bound});
  }
  return {command:{op:'batch',commands,expectRevision:model.revision},report,axes,origin:space.camera.origin};
}
