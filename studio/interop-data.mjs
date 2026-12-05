import {setValue} from './change-data.mjs';

export function planInterop(model,index,cmd) {
  if(cmd.op!=='interop.meta')return null;
  if(!['cubism-cdi3','spine-4.2'].includes(cmd.format) || !cmd.value || typeof cmd.value!=='object' || Array.isArray(cmd.value))throw Error('外部格式元数据无效');
  return [model.interop?setValue(model,['interop',cmd.format],cmd.value):setValue(model,['interop'],{[cmd.format]:cmd.value})];
}
