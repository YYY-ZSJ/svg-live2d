import {listSplice,setValue,removeValue,nodePath} from './change-data.mjs';
import {attachRest,sourceSpaces} from './binding-anchors.mjs';
import {bindingTypes,bindingId} from './rig-check.mjs';

const safeId=id=>typeof id==='string' && /^[\p{L}_][\p{L}\d_.:-]*$/u.test(id) && !['constructor','prototype','__proto__'].includes(id);
function parameter(model,cmd) {
  const id=cmd.id;
  if(!safeId(id)) throw Error('参数 ID 无效');
  const p=['rig','parameters',id], pose=['pose',id];
  if(cmd.op==='param.remove') {
    if(!Object.hasOwn(model.rig.parameters,id)) throw Error('参数不存在 '+id);
    return [removeValue(model,p),removeValue(model,pose)];
  }
  const {min,max,label=id,unit=''}=cmd.value??{};
  const initial=cmd.initial??model.pose[id]??Math.max(min,Math.min(0,max));
  if(!Number.isFinite(min)||!Number.isFinite(max)||min>=max||!Number.isFinite(initial)||initial<min||initial>max||typeof label!=='string'||typeof unit!=='string') throw Error('参数范围、默认值或名称无效');
  return [setValue(model,p,{min,max,label,unit}),setValue(model,pose,initial)];
}
export function planRig(model,index,cmd) {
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
    if(i<0) throw Error('请先建立绑定 '+id);
    // Source coordinates in the existing definition form the desired rest pose when manually rebinding.
    const anchors=attachRest(kind,records[i],index,sourceSpaces(model.source.svg),cmd.sourceIds);
    return [setValue(model,[...path,i,'anchors'],anchors)];
  }
  if(cmd.op==='binding.remove') {
    if(i<0) throw Error('绑定不存在 '+id);
    return [listSplice(model,path,i,1)];
  }
  if(!value||bindingId(kind,value)!==id) throw Error('绑定 ID 与配置不一致');
  if(r[field]===undefined) return [setValue(model,path,[value])];
  return [listSplice(model,path,i<0?records.length:i,i<0?0:1,[value])];
}
// v1 profiles store measured anchors as coordinates. Capture their relationship to the original paths before the first point edit.
export function captureLegacyAnchors(model,index,cmd) {
  if(!['point','arc'].includes(cmd.op)||!index.has(cmd.id)) return [];
  const path=nodePath(model,cmd.id), lineage=new Set();
  let n=model.source.svg;lineage.add(n[1].id);
  for(const i of path.slice(2)){n=n[i];lineage.add(n[1].id);}
  const deltas=[];let spaces;
  for(const [kind,field] of [['eye','eyes'],['strand','strands']]) {
    model.rig[field].forEach((r,i)=>{
      if(r.anchors || !(kind==='eye'?r.aperture===cmd.id||r.members.upper.includes(cmd.id):lineage.has(r.target))) return;
      const anchors=attachRest(kind,r,index,spaces??=sourceSpaces(model.source.svg));
      deltas.push(setValue(model,['rig',field,i,'anchors'],anchors));
    });
  }
  return deltas;
}
