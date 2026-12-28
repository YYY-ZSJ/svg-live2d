import {pinChoices,pinPlan} from './structure-pin.mjs';
import {independentAxes,poseAxis} from './structure-pose-axis.mjs';
import {validParamId} from './parameter-id.mjs';
import {fields} from './ai-cues.mjs';

export const pinHelp={
  one:{pin:{target:'pendant',kind:'accessory',root:[82,44],tip:[85,90],angle:15,at:.6}},
  pair:{pin:{posed:'open.svg',kind:'accessory',at:1}},
  parts:{pin:{posed:'lifted.svg',parts:[{target:'tuft',kind:'hair'},{targets:['brace','stone'],kind:'accessory'}],at:.75}},
  input:'同坐标系、相同 ID 和路径拓扑。CLI 的 posed 文件相对请求解析，编辑页传角色对象。指定 parts 可分别命名 parameter。',
  repair:'用 binding-brief 工程 {"table":"parts","q":"袖","status":"confirmed"} 查旧 ID，将第二列填入 pin.replace。省略 at 保留原有表演。',
  scope:'省略目标时按对应点的刚性运动分组，不推断材质、父子和隐藏结构。根与末端为 SVG 根坐标。at 让部件在指定秒数到达目标并回到原动作，省略只做绑定。'
};

const selection=['target','targets','parameter','root','tip','angle','replace','note'];
function fit(model,posed,row){
  const targets=row.targets??(row.target!==undefined?[row.target]:[]);
  if(row.target!==undefined&&row.targets!==undefined)throw Error('target 和 targets 只能指定一个');
  if(row.targets!==undefined&&(!Array.isArray(row.targets)||!row.targets.length))throw Error('targets 需要非空绘片列表');
  if(posed){
    if(['root','tip','angle'].some(k=>row[k]!==undefined))throw Error('参考姿态和手工轴不可混用');
    return {...row,...poseAxis(model,posed,targets)};
  }
  if(!Array.isArray(targets)||!targets.length)throw Error('请给出目标绘片或提供 posed 参考');
  return {...row,targets};
}

function movements(model,spec){
  const {posed,kind,parts}=spec;
  if(posed!==undefined&&(!posed?.source?.svg||!Array.isArray(posed.view)))throw Error('posed 需要另一份分层稿');
  if(parts!==undefined){
    if(!Array.isArray(parts)||!parts.length||selection.some(k=>spec[k]!==undefined))throw Error('parts 需要非空列表，目标和支点应放在各部件内');
    return parts.map((row,i)=>{
      const where='pin.parts['+i+']';
      try{
        fields(row,['kind',...selection],where);
        if(!row.target&&!row.targets?.length)throw Error('parts 内需明确选择目标');
        return fit(model,posed,{kind,...row});
      }catch(error){error.at=where;throw error;}
    });
  }
  if(!posed||spec.target!==undefined||spec.targets!==undefined)return [fit(model,posed,spec)];
  if(selection.some(k=>spec[k]!==undefined))return [fit(model,posed,spec)];
  return independentAxes(model,posed).map(move=>({kind,...move}));
}

const rounded=v=>+v.toFixed(6);
export function planPins(model,spec,emit){
  fields(spec,['posed','kind','parts','at',...selection],'pin');
  if(spec.at!==undefined&&(!Number.isFinite(spec.at)||spec.at<0||spec.at>model.animation.duration)){
    const error=Error('pin.at 需要主轴内的秒数');error.at='pin.at';throw error;
  }
  const rows=movements(model,spec),prior=pinChoices(model);
  const parameters=new Set(Object.keys(model.rig.parameters)),used=new Set(),values={},parts=[];
  let next=1;
  for(const [i,row] of rows.entries()){
    const where=spec.parts?'pin.parts['+i+']':'pin';
    try{
      const old=row.replace&&prior.find(p=>p.id===row.replace);
      while(parameters.has('swing'+next))next++;
      const parameter=row.parameter??old?.parameter??'swing'+next;
      if(!validParamId(parameter))throw Error('无效驱动参数 '+parameter);
      parameters.add(parameter);
      for(const id of row.targets){
        if(used.has(id))throw Error('绘片被重复指定 '+id);
        used.add(id);
      }
      const note=row.note??(spec.posed?'双稿配对 '+row.count+' 点，最大残差 '+rounded(row.maxError):'按指定的绘片和根坐标设置支点');
      const batch=pinPlan(model,{...row,parameter,note,reviewer:'agent'});
      for(const op of batch.commands)emit(op,where);
      if(spec.at!==undefined){
        if(!Number.isFinite(row.angle)||old?.gain===0)throw Error('播放需要明确的旋转角度及非零驱动');
        const value=row.angle/(old?.gain??1),p=model.rig.parameters[parameter];
        if(p&&(value<p.min-1e-8||value>p.max+1e-8))throw Error(parameter+' 目标角度超出已有驱动范围');
        if(Object.hasOwn(values,parameter)&&Math.abs(values[parameter]-value)>1e-7)throw Error('同一参数不能同时指定两个角度');
        values[parameter]=value;
      }
      parts.push({parameter,target:row.targets[0],pieces:row.targets.length,root:row.root.map(rounded),
        angle:row.angle===undefined?undefined:rounded(row.angle),error:row.maxError===undefined?undefined:rounded(row.maxError)});
    }catch(error){error.at??=where;throw error;}
  }
  const cue=spec.at===undefined?undefined:{at:spec.at,values};
  return {cue,summary:{count:parts.length,parts:parts.slice(0,6)}};
}
