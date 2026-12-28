import {listSplice,setValue,removeValue,nodePath} from './change-data.mjs';
import {attachRest,sourceSpaces} from './binding-anchors.mjs';
import {bindingTypes,bindingId} from './rig-check.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {checkCoverage} from './crossing-coverage.mjs';
import {fitEye} from './eye-fit.mjs';

import {validParamId} from './parameter-id.mjs';
import {planParameterRename} from './parameter-rename.mjs';
import {planParameterList} from './parameter-library.mjs';

function parameter(model,cmd) {
  const id=cmd.id;
  if(!validParamId(id)) throw Error('参数 ID 无效');
  const p=['rig','parameters',id], pose=['pose',id];
  if(cmd.op==='param.remove') {
    if(!Object.hasOwn(model.rig.parameters,id)) throw Error('参数不存在 '+id);
    return [removeValue(model,p),removeValue(model,pose)];
  }
  const prior=model.rig.parameters[id];
  const {min,max,label=prior?.label??id,unit=prior?.unit??'',channel=prior?.channel,repeat=prior?.repeat,timePrecision=prior?.timePrecision}=cmd.value??{};
  if(repeat!==undefined&&typeof repeat!=='boolean')throw Error('参数循环选项需要布尔值');
  const neutral=cmd.value?.default??prior?.default??Math.max(min,Math.min(0,max));
  const initial=cmd.initial??model.pose[id]??neutral;
  if(!Number.isFinite(min)||!Number.isFinite(max)||min>=max||![initial,neutral].every(v=>Number.isFinite(v)&&v>=min&&v<=max)||typeof label!=='string'||typeof unit!=='string') throw Error('参数范围、默认值或名称无效');
  return [setValue(model,p,{min,max,label,unit,default:neutral,...(channel?{channel}:{}),...(repeat?{repeat}:{}),...(timePrecision?{timePrecision}:{})}),setValue(model,pose,initial)];
}
export function planRig(model,index,cmd) {
  if(cmd.op==='param.rename')return planParameterRename(model,cmd.map).deltas;
  if(cmd.op==='param.group'||cmd.op==='param.bookmark')return planParameterList(model,cmd);
  if(cmd.op==='crossing.coverage'){
    const i=(model.rig.crossings??[]).findIndex(r=>r.id===cmd.id);
    if(i<0)throw Error('请先保存局部绘序规则');
    const path=['rig','crossings',i,'coverage'];
    if(cmd.value===null){if(!model.rig.crossings[i].coverage)throw Error('此规则没有固定尺寸采样');return [removeValue(model,path)];}
    checkCoverage(cmd.value,model.rig.crossings[i]);
    if(cmd.value.sourceFingerprint!==sourceFingerprint(model))throw Error('原图或视图已变化，请重新采样');
    return [setValue(model,path,structuredClone(cmd.value))];
  }
  if(cmd.op==='binding.fitEye'){
    let definition=cmd.value;
    if(cmd.id!==undefined){
      if(definition!==undefined)throw Error('指定 id 重拟合时无需传入 value');
      const eye=model.rig.eyes.find(e=>e.surface===cmd.id);
      if(!eye)throw Error('请先建立眼睛绑定 '+cmd.id);
      const {anchors,fit,...source}=eye;
      definition={...source,closedFraction:fit?.closedFraction};
    }
    if(!definition)throw Error('需要眼部定义 value 或已绑定的 id');
    return planRig(model,index,{op:'binding.set',kind:'eye',value:fitEye(index,definition)});
  }
  if(cmd.op==='param.set'||cmd.op==='param.remove') return parameter(model,cmd);
  if(!['binding.set','binding.remove','binding.rebind'].includes(cmd.op)) return null;
  const {kind}=cmd;
  if(!Object.hasOwn(bindingTypes,kind)) throw Error('未知绑定种类');
  const {field,key}=bindingTypes[kind], path=['rig',field], r=model.rig;
  if(!key) {
    if(cmd.op==='binding.rebind') throw Error('重新附着适用于眼睑和发束');
    return [setValue(model,path,cmd.op==='binding.remove'?null:cmd.value)];
  }
  const records=r[field]??[], value=structuredClone(cmd.value);
  const id=cmd.id??(value&&bindingId(kind,value));
  if(typeof id!=='string'||!id.length) throw Error('绑定需要稳定 ID');
  const i=records.findIndex(s=>bindingId(kind,s)===id);
  if(cmd.op==='binding.rebind') {
    if(!['eye','strand'].includes(kind))throw Error('重新附着适用于眼睑和发束');
    if(i<0) throw Error('请先建立绑定 '+id);
    const keys=kind==='eye'?['restUpper','closedAnchors']:['root','tip'];
    if(cmd.rest && Object.keys(cmd.rest).some(k=>!keys.includes(k)))throw Error('该绑定不接受指定的静止几何');
    const record={...records[i],...cmd.rest};
    const anchors=attachRest(kind,record,index,sourceSpaces(model.source.svg),cmd.sourceIds);
    return [...Object.entries(cmd.rest??{}).map(([k,v])=>setValue(model,[...path,i,k],v)),setValue(model,[...path,i,'anchors'],anchors)];
  }
  if(cmd.op==='binding.remove') {
    if(i<0) throw Error('绑定不存在 '+id);
    return [listSplice(model,path,i,1)];
  }
  if(!value||bindingId(kind,value)!==id) throw Error('绑定 ID 与配置不一致');
  if(r[field]===undefined) return [setValue(model,path,[value])];
  return [listSplice(model,path,i<0?records.length:i,i<0?0:1,[value])];
}
// Capture v1 measured anchors while their original paths and rest coordinate spaces are still available.
export function captureLegacyAnchors(model,index,cmd) {
  const geometry=['point','arc','transform','reparent','delete'].includes(cmd.op) || (cmd.op==='attr' && ['d','transform','cx','cy','rx','ry','r'].includes(cmd.name));
  if(!geometry || !index.has(cmd.id))return [];
  const path=nodePath(model,cmd.id), lineage=new Set();
  let n=model.source.svg;lineage.add(n[1].id);
  for(const i of path.slice(2)){n=n[i];lineage.add(n[1].id);}
  const affected=new Set();
  function collect(node){if(!Array.isArray(node))return;if(node[1].id)affected.add(node[1].id);for(const child of node.slice(2))collect(child);}
  collect(n);
  const deltas=[];let spaces;
  for(const [kind,field] of [['eye','eyes'],['strand','strands']]) {
    model.rig[field].forEach((r,i)=>{
      if(r.anchors || !(kind==='eye'?affected.has(r.aperture)||r.members.upper.some(id=>affected.has(id)||lineage.has(id)):lineage.has(r.target)||affected.has(r.target)))return;
      const anchors=attachRest(kind,r,index,spaces??=sourceSpaces(model.source.svg));
      deltas.push(setValue(model,['rig',field,i,'anchors'],anchors));
    });
  }
  return deltas;
}

export function planDriver(model,index,cmd){
  if(!['driver.set','driver.remove'].includes(cmd.op))return null;
  const path=['rig','parameterDrivers'],list=model.rig.parameterDrivers??[];
  const i=list.findIndex(v=>v.target===cmd.target);
  if(cmd.op==='driver.remove'){
    if(i<0)throw Error('此参数没有驱动 '+cmd.target);
    return [listSplice(model,path,i,1)];
  }
  const d={target:cmd.target,source:cmd.source,keys:structuredClone(cmd.keys)};
  return [model.rig.parameterDrivers?listSplice(model,path,i<0?list.length:i,i<0?0:1,[d]):setValue(model,path,[d])];
}
