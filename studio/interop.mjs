import {indexTree} from './model.mjs';
import {readDisplay,writeDisplay} from './interop-cubism.mjs';
import {readSpine,writeSpine} from './interop-spine.mjs';

export function prepareImport(model,format,data,options={}) {
  if(format==='cubism-cdi3')return readDisplay(model,data,options);
  if(format==='spine-4.2')return readSpine(model,indexTree(model.source.svg),data,options);
  throw Error('不支持的外部格式 '+format);
}
export function exportFormat(model,format,options={}) {
  if(format==='cubism-cdi3')return writeDisplay(model);
  if(format==='spine-4.2')return writeSpine(model,options);
  throw Error('不支持的外部格式 '+format);
}
