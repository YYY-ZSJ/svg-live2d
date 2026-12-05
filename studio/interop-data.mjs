import {setValue} from './change-data.mjs';

export function planInterop(model,index,cmd) {
  if(cmd.op!=='interop.meta')return null;
  if(!['cubism-cdi3','spine-4.2'].includes(cmd.format) || !cmd.value || typeof cmd.value!=='object' || Array.isArray(cmd.value))throw Error('外部格式元数据无效');
  const deltas=[model.interop?setValue(model,['interop',cmd.format],cmd.value):setValue(model,['interop'],{[cmd.format]:cmd.value})];
  if(cmd.format==='cubism-cdi3') {
    if(!['Parameters','ParameterGroups','Parts'].every(k=>Array.isArray(cmd.value[k])))throw Error('Cubism 显示记录不完整');
    for(const {Id,Name} of cmd.value.Parameters) {
      const p=Object.hasOwn(model.rig.parameters,Id)?model.rig.parameters[Id]:null;
      if(p && typeof Name==='string' && p.label!==Name)deltas.push(setValue(model,['rig','parameters',Id,'label'],Name));
    }
  }
  return deltas;
}
