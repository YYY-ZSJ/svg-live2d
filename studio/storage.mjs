import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {documentSession} from './model.mjs';
export const home=path.dirname(fileURLToPath(import.meta.url));
const read=name=>fs.readFileSync(path.join(home,name),'utf8');
export function pack(model,mode,live=false) {
  if(!['editor','player'].includes(mode)) throw Error('模式应为 editor 或 player');
  const files=['model','geometry','svg-dom','eyelids','draw-islands','runtime','live-client','ui'];
  const js=files.map(n=>read(n+'.mjs').replace(/^import .*?;\r?$/gm,'').replace(/^export /gm,'')).join('\n');
  const json=JSON.stringify(model).replaceAll('<','\\u003c');
  return read('shell.html').replace('__MODE__',mode).replace('__LIVE__',String(live)).replace('/*__STUDIO_CSS__*/',()=>read('studio.css'))
    .replace('__PROJECT_JSON__',()=>json).replace('/*__STUDIO_JS__*/',()=>js);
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
