import {releaseDocument,renderDocument} from './release-document.mjs';
import {checkFilm,newFilm} from './scene-model.mjs';
import {runtimeModel} from './web-runtime.mjs';
import {checkResources} from './export-frame.mjs';
import {sequenceZip} from './export-zip.mjs';

// The SDK has a flat module tree. Undo only the static import specifiers
// rewritten in storage.addModules. The CLI copy is the byte-level reference.
function moduleSource(uri){
  const prefix='data:text/javascript;base64,';
  if(!uri.startsWith(prefix))throw Error('运行库需要编辑器内嵌的本机模块');
  const bytes=Uint8Array.from(atob(uri.slice(prefix.length)),v=>v.charCodeAt(0));
  const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  return source.replace(/(\b(?:from|import)\s*)(['"])studio\/([\w-]+\.mjs)\2/g,'$1$2./$3$2');
}

async function sdkZip(model,config,imports){
  const page=releaseDocument(model,config,imports);
  const zip=sequenceZip(),add=(name,data)=>zip.add(name,new Blob([data]));
  await add('index.html',page);
  await add('model.json',JSON.stringify(runtimeModel(model)));
  if(config.license)await add('LICENSE',config.license);
  for(const key of config.modules){
    if(!/^studio\/[\w-]+\.mjs$/.test(key))throw Error('未识别的运行库模块 '+key);
    await add(key.slice('studio/'.length),moduleSource(imports[key]));
  }
  return zip.finish();
}

const names={release:'.html',scene:'.scene.html',stream:'.stream.html',sdk:'.sdk.zip'};

export async function workspaceFile(model,kind,manifest,imports){
  if(!Object.hasOwn(names,kind))throw Error('未知的导出目标');
  if(kind!=='release')checkResources(model);
  const config=kind==='release'?manifest:manifest[kind];
  const name=model.title+names[kind];
  if(kind==='sdk')return {name,data:await sdkZip(model,config,imports),type:'application/zip'};
  const data=kind==='scene'?renderDocument(config,imports,{FILM:checkFilm(newFilm(model))}):releaseDocument(model,config,imports);
  return {name,data,type:'text/html;charset=utf-8'};
}

export function setupWorkspaceExports(el,{model,saveAs,notify}){
  for(const kind of Object.keys(names))el(kind).onclick=async()=>{
    const status=el('delivery');
    el('settings').disabled=true;
    status.removeAttribute('data-error');status.textContent='正在打包…';
    try{
      const manifest=JSON.parse(document.getElementById('releaseManifest').textContent);
      const {imports}=JSON.parse(document.querySelector('script[type="importmap"]').textContent);
      const {name,data,type}=await workspaceFile(model(),kind,manifest,imports);
      saveAs(name,data,type);status.textContent='已导出 '+name;
    }catch(error){status.setAttribute('data-error','');notify(error.message);status.textContent=error.message;}
    finally{el('settings').disabled=false;}
  };
}
