import fs from 'node:fs';
import path from 'node:path';
import {outputTemplate} from './storage.mjs';
import {releaseDocument} from './release-document.mjs';
import {checkedSettings,maxProfileBytes} from './stream-settings.mjs';
import {cameraFiles} from './stream-devices.mjs';

function assetsAt(folder){
  if(!folder)return null;
  const files={};
  for(const [key,name] of Object.entries(cameraFiles))files[key]=fs.readFileSync(path.join(folder,name),'base64');
  files.license=fs.readFileSync(path.join(folder,'LICENSE.txt'),'utf8');
  return files;
}

function loadProfile(parameters,file){
  if(!file)return null;
  if(fs.statSync(file).size>maxProfileBytes)throw Error('设置文件超过 64 KB');
  return checkedSettings(parameters,JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')));
}

export function exportStream(model,file,folder,profileFile){
  const profile=loadProfile(model.rig.parameters,profileFile);
  const {config,imports}=outputTemplate('stream');
  const html=releaseDocument(model,config,imports,assetsAt(folder),profile);
  fs.writeFileSync(file,html,{flag:'wx'});
  return {file,cameraBundled:!!folder,bytes:Buffer.byteLength(html)};
}
