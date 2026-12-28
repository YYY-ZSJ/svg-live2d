import {channelId} from './parameter-id.mjs';
import {setValue} from './change-data.mjs';

export function planInterop(model,index,cmd) {
  // The source clip was just validated by the same import transaction.
  // Recording a full before/after array per key grows the history quadratically.
  if(cmd.op==='interop.events'){
    const {animation}=model,clip=animation.clips?.find(c=>c.id===cmd.clip);
    if(animation.events?.length)throw Error('主时间轴已有事件，请使用 animation:false 导入命名片段');
    if(!clip?.events?.length)throw Error('找不到需要导入的片段事件');
    return [setValue(model,['animation','events'],[...clip.events].sort((a,b)=>a.time-b.time))];
  }
  if(cmd.op!=='interop.meta')return null;
  if(!['cubism-cdi3','spine-4.2'].includes(cmd.format) || !cmd.value || typeof cmd.value!=='object' || Array.isArray(cmd.value))throw Error('外部格式元数据无效');
  const deltas=[model.interop?setValue(model,['interop',cmd.format],cmd.value):setValue(model,['interop'],{[cmd.format]:cmd.value})];
  if(cmd.format==='cubism-cdi3') {
    if(!['Parameters','ParameterGroups','Parts'].every(k=>Array.isArray(cmd.value[k])))throw Error('Cubism 显示记录不完整');
    for(const {Id,Name} of cmd.value.Parameters) {
      if(cmd.value.Links&&cmd.value.Links[Id]!==Id)continue;
      const key=channelId(model.rig.parameters,Id),p=key&&model.rig.parameters[key];
      if(p && typeof Name==='string' && p.label!==Name)deltas.push(setValue(model,['rig','parameters',key,'label'],Name));
    }
  }
  return deltas;
}
