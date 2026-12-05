import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {documentSession} from './model.mjs';
export const home=path.dirname(fileURLToPath(import.meta.url));
const read=name=>fs.readFileSync(path.join(home,name),'utf8');
// Native modules keep their own scopes, including cycles. The map travels inside the offline document.
function browserImports(entry) {
  const imports={}, pending=[entry];
  while(pending.length) {
    const name=pending.pop(), key='studio/'+name;
    if(Object.hasOwn(imports,key)) continue;
    const source=read(name).replace(/(\b(?:from|import)\s*)(['"])\.\/([\w./-]+\.mjs)\2/g,(_match,prefix,quote,relative)=>{
      const target=path.posix.normalize(path.posix.join(path.posix.dirname(name),relative));
      if(target.startsWith('../')) throw Error('浏览器模块超出 Studio 目录');
      pending.push(target);
      return prefix+quote+'studio/'+target+quote;
    });
    imports[key]='data:text/javascript;base64,'+Buffer.from(source).toString('base64');
  }
  return JSON.stringify({imports});
}
export function pack(model,mode,live=false) {
  if(!['editor','player'].includes(mode)) throw Error('模式应为 editor 或 player');
  const json=JSON.stringify(model).replaceAll('<','\\u003c');
  return read('shell.html').replace('__MODE__',mode).replace('__LIVE__',String(live)).replace('/*__STUDIO_CSS__*/',()=>read('studio.css'))
    .replace('__PROJECT_JSON__',()=>json).replace('__STUDIO_IMPORTS__',()=>browserImports('ui.mjs'));
}
export function mutateFile(file,command) {
  const lock=file+'.lock', fd=fs.openSync(lock,'wx'), tmp=file+'.'+randomUUID()+'.tmp';
  try {
    const model=JSON.parse(fs.readFileSync(file,'utf8'));
    documentSession(model).dispatch(command);
    fs.writeFileSync(tmp,JSON.stringify(model),'utf8');fs.renameSync(tmp,file);
    return {revision:model.revision,cursor:model.history.cursor};
  } finally {
    fs.closeSync(fd);fs.rmSync(lock,{force:true});fs.rmSync(tmp,{force:true});
  }
}
