import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {documentSession} from './model.mjs';
import {writeSelection} from './workspace-selection.mjs';
export const home=path.dirname(fileURLToPath(import.meta.url));
const read=name=>fs.readFileSync(path.join(home,name),'utf8');
// Native modules keep their own scopes, including cycles. The map travels inside the offline document.
function browserImports(entry) {
  const imports={}, pending=[entry];
  while(pending.length) {
    const name=pending.pop(), key='studio/'+name;
    if(Object.hasOwn(imports,key)) continue;
    const shared='../svg-live2d/template/vector-art.mjs';
    let source=read(name);
    if(source.includes("'"+shared+"'")){
      imports['skill/vector-art']='data:text/javascript;base64,'+Buffer.from(read(shared)).toString('base64');
      source=source.replaceAll("'"+shared+"'", "'skill/vector-art'");
    }
    source=source.replace(/(\b(?:from|import)\s*)(['"])\.\/([\w./-]+\.mjs)\2/g,(_match,prefix,quote,relative)=>{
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
  const lock=file+'.lock';
  let fd;
  try {fd=fs.openSync(lock,'wx');}
  catch(error){
    if(error.code!=='EEXIST')throw error;
    throw Error('工程已有写入锁，请待写入结束后重试。若写入程序已中断，可用 recover 原工程 新工程 --latest-valid 另存最新有效版本。',{cause:error});
  }
  try {
    const original=fs.readFileSync(file),model=JSON.parse(original),session=documentSession(model);
    if(command.op==='selection.set'){
      if(command.expectRevision!==undefined&&command.expectRevision!==model.revision)throw Error('工程版本冲突');
      const selection=writeSelection(model,session.index,command);
      replaceFile(file,JSON.stringify(model));
      return {revision:model.revision,cursor:model.history.cursor,selection};
    }
    const revision=model.revision;
    if(session.dispatch(command)!==revision){
      replaceFile(file+'.bak',original);
      replaceFile(file,JSON.stringify(model));
    }
    return {revision:model.revision,cursor:model.history.cursor};
  } finally {
    fs.closeSync(fd);fs.rmSync(lock,{force:true});
  }
}

function replaceFile(file,data,exclusive=false) {
  const tmp=file+'.'+randomUUID()+'.tmp';
  try {
    fs.writeFileSync(tmp,data,{flag:'wx',flush:true});
    if(!exclusive)fs.renameSync(tmp,file);
    else {
      try {fs.linkSync(tmp,file);}
      catch(error) {
        if(!['ENOSYS','ENOTSUP','EOPNOTSUPP','EPERM'].includes(error.code))throw error;
        // Removable volumes may not support hard links. Exclusive copy still preserves an existing target.
        fs.copyFileSync(tmp,file,fs.constants.COPYFILE_EXCL);
      }
    }
  } finally {fs.rmSync(tmp,{force:true});}
}

export function recoveryCopy(file,latestValid=false) {
  const rejected=[];
  for(const source of latestValid?['current','backup']:['backup']){
    try {
      const bytes=fs.readFileSync(source==='current'?file:file+'.bak'),model=JSON.parse(bytes);
      documentSession(model);
      return {bytes,model,source,rejected};
    } catch(error){rejected.push({source,reason:error.message});}
  }
  throw Error('无法取得有效工程 · '+rejected.map(item=>item.source+' '+item.reason).join(' | '));
}
export function recoverFile(file,destination,latestValid=false) {
  if(!destination)throw Error('请指定恢复副本的新文件名');
  const {bytes,model,source,rejected}=recoveryCopy(file,latestValid);
  replaceFile(destination,bytes,true);
  return {file:destination,source,rejected,revision:model.revision,cursor:model.history.cursor};
}
