import fs from 'node:fs';
import {basename,dirname,isAbsolute,relative,resolve,sep} from 'node:path';
import {collectCubism,readExchangeZip} from './cubism-files.mjs';
import {readAtlas} from './interop-spine-textures.mjs';

const MiB=1024*1024;
export const maxJson=96*MiB,maxPackage=64*MiB;
export {outputFormat} from './interop-asset-guide.mjs';

export function sizeOf(file,limit=maxJson){
  const stat=fs.statSync(file);
  if(!stat.isFile())throw Error('需要文件路径 '+basename(file));
  if(stat.size>limit)throw Error(basename(file)+' 超出读取上限 '+Math.floor(limit/MiB)+' MiB');
  return stat.size;
}

export function adjacent(source,name){
  if(typeof name!=='string'||isAbsolute(name)||name.split(/[\\/]/).includes('..')||/[:?#%\u0000-\u001f]/.test(name))
    throw Error('只读取同目录及子目录内的相对路径 '+String(name).slice(0,90));
  const root=fs.realpathSync(dirname(source));
  const target=fs.realpathSync(resolve(root,name.replaceAll('\\','/'))),local=relative(root,target);
  if(isAbsolute(local)||local==='..'||local.startsWith('..'+sep))throw Error('引用越出目录 '+name);
  return target;
}

function parseJson(text,name){
  try{return JSON.parse(text.replace(/^\uFEFF/,''));}
  catch(e){
    if(!(e instanceof SyntaxError))throw e;
    const pos=e.message.match(/position \d+|line \d+ column \d+/)?.[0];
    throw Error(name+' JSON 无效'+(pos?' '+pos:''));
  }
}

export function readJson(file){
  sizeOf(file);
  return parseJson(fs.readFileSync(file,'utf8'),basename(file));
}

async function stdinJson(){
  if(process.stdin.isTTY)throw Error('--stdin 需要从管道输入选项');
  const chunks=[];
  let bytes=0;
  for await(const data of process.stdin){
    bytes+=data.length;
    if(bytes>maxJson)throw Error('选项超出读取上限');
    chunks.push(data);
  }
  return parseJson(Buffer.concat(chunks).toString('utf8'),'--stdin');
}

export async function readOptions(opt,legacy){
  if(!opt)return {};
  try{
    const inline=!legacy&&/^\s*[\[{]/.test(opt);
    if(inline&&Buffer.byteLength(opt)>maxJson)throw Error('选项超出读取上限');
    const data=inline?parseJson(opt,'选项'):!legacy&&opt==='--stdin'?await stdinJson():readJson(opt);
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('需要 JSON 对象格式的映射选项');
    if(!legacy&&data.requireClean!==undefined&&typeof data.requireClean!=='boolean')throw Error('requireClean 必须为布尔值');
    return data;
  }catch(error){
    throw Object.assign(error,{at:'asset.options',hint:'请提供 JSON 对象、选项文件或用 --stdin 从管道读取'});
  }
}

function identify(data){
  if(data?.format==='svg-live2d.studio')return 'studio';
  if(data?.format==='svg-live2d.cubism-bindings')return 'cubism-bindings';
  if(data?.skeleton?.spine){
    if(!/^4\.2(?:\.|$)/.test(data.skeleton.spine))throw Error('需要 Spine 4.2 JSON，当前 '+data.skeleton.spine);
    return 'spine-4.2';
  }
  if(data?.FileReferences)return 'cubism-model3';
  if(Array.isArray(data?.PhysicsSettings))return 'cubism-physics3';
  if(Array.isArray(data?.Curves))return 'cubism-motion3';
  if(Array.isArray(data?.Groups))return 'cubism-pose3';
  if(Array.isArray(data?.Parameters)){
    if(data.Type==='Live2D Expression'||data.Parameters.some(p=>p?.Value!=null))return 'cubism-exp3';
    return 'cubism-cdi3';
  }
  throw Error('未识别的资产，请提供 Studio、Spine 4.2、Cubism JSON 或迁移 ZIP');
}

async function collection(file,manifest){
  let remaining=maxPackage;
  return collectCubism(manifest,name=>{
    const local=adjacent(file,name);
    if(!local.toLowerCase().endsWith('.json'))throw Error('需要 JSON 引用 '+name);
    remaining-=sizeOf(local,remaining);
    return fs.readFileSync(local,'utf8');
  });
}

export async function readAsset(file,format='auto'){
  const name=basename(file),bytes=sizeOf(file);
  if(/\.(moc3|cmo3|skel)$/i.test(name))throw Error('不直接读取二进制 '+name+'，请选择可读 JSON');
  if(/\.atlas(?:\.txt)?$/i.test(name)){
    sizeOf(file,8*MiB);
    return {format:'spine-atlas',name,bytes,data:readAtlas(fs.readFileSync(file,'utf8'))};
  }
  if(/\.zip$/i.test(name)){
    sizeOf(file,maxPackage);
    const data=await readExchangeZip(new Blob([fs.readFileSync(file)]),maxPackage);
    return {format:'cubism-model3',name,bytes,data};
  }
  const json=readJson(file);
  if(format==='auto')format=identify(json);
  const data=format==='cubism-model3'?await collection(file,json):json;
  return {format,name,bytes,data};
}
