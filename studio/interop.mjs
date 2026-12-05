import {indexTree} from './model.mjs';
import {readDisplay,writeDisplay} from './interop-cubism.mjs';
import {readSpine,writeSpine} from './interop-spine.mjs';
import {sourceFingerprint} from './source-identity.mjs';

export function prepareImport(model,format,data,options={}) {
  let result;
  if(format==='cubism-cdi3')result=readDisplay(model,data,options);
  else if(format==='spine-4.2')result=readSpine(model,indexTree(model.source.svg),data,options);
  else throw Error('不支持的外部格式 '+format);
  result.command.expectRevision=model.revision;
  result.command.expectSourceFingerprint=sourceFingerprint(model);
  return result;
}
export function exportFormat(model,format,options={}) {
  if(format==='cubism-cdi3')return writeDisplay(model);
  if(format==='spine-4.2')return writeSpine(model,options);
  throw Error('不支持的外部格式 '+format);
}
