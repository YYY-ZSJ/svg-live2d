import {indexTree} from './model.mjs';
import {readPhysics} from './cubism-physics.mjs';
import {readPose,writePose} from './cubism-pose.mjs';
import {writePhysics} from './cubism-physics-export.mjs';
import {readBindings,writeBindings} from './cubism-bindings.mjs';
import {prepareAssets} from './cubism-assets.mjs';
import {readCubismMotion} from './interop-cubism-motion.mjs';
import {writeCubismMotion} from './interop-cubism-export.mjs';
import {readDisplay,writeDisplay} from './interop-cubism.mjs';
import {readSpine,writeSpine} from './interop-spine.mjs';
import {sourceFingerprint} from './source-identity.mjs';

export function prepareImport(model,format,data,options={}) {
  let result;
  if(format==='cubism-pose3')result=readPose(model,data,options);
  else if(format==='cubism-physics3')result=readPhysics(model,data,options);
  else if(format==='cubism-bindings')result=readBindings(model,data,options);
  else if(format==='cubism-model3')result=prepareAssets(model,data,options);
  else if(format==='cubism-cdi3')result=readDisplay(model,data,options);
  else if(['cubism-motion3','cubism-exp3'].includes(format))result=readCubismMotion(model,format,data,options);
  else if(format==='spine-4.2')result=readSpine(model,indexTree(model.source.svg),data,options);
  else throw Error('不支持的外部格式 '+format);
  if(!result.command)return result;
  result.command.expectRevision=model.revision;
  result.command.expectSourceFingerprint=sourceFingerprint(model);
  return result;
}
export function exportFormat(model,format,options={}) {
  if(['cubism-motion3','cubism-exp3'].includes(format))return writeCubismMotion(model,format,options);
  if(format==='cubism-pose3')return writePose(model,options);
  if(format==='cubism-physics3')return writePhysics(model,options);
  if(format==='cubism-bindings')return writeBindings(model);
  if(format==='cubism-cdi3')return writeDisplay(model);
  if(format==='spine-4.2')return writeSpine(model,options);
  throw Error('不支持的外部格式 '+format);
}
