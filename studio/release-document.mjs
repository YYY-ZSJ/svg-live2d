import {runtimeModel} from './web-runtime.mjs';

export const scriptJson=data=>JSON.stringify(data).replaceAll('<','\\u003c');

export function renderDocument({template,modules},available,fields){
  const imports={};
  for(const name of modules){
    if(!Object.hasOwn(available,name))throw Error('发行页缺少模块 '+name);
    imports[name]=available[name];
  }
  const data={...fields,IMPORTS:{imports}};
  return template.replace(/__(MODEL|IMPORTS|FILM|VISION|PROFILE)__/g,(_,key)=>scriptJson(data[key]));
}

export function releaseDocument(model,config,available,vision=null,profile=null){
  return renderDocument(config,available,{MODEL:runtimeModel(model),VISION:vision,PROFILE:profile});
}
