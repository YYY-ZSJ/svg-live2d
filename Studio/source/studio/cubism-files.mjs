import {storedPackage} from './stored-package.mjs';

export const exchangeFormat='svg-live2d.cubism-assets';

// FileReferences are resolved within the selected directory. Only declared JSON
// assets are read, even if a model refers to other files on the same machine.
export function jsonPath(value){
  if(typeof value!=='string'||!value.trim())throw Error('缺少文件名');
  const path=value.replaceAll('\\','/').replace(/^(?:\.\/)+/,'');
  if(path.split('/').some(s=>!s||s==='.'||s==='..')||/[:?#%\u0000-\u001f]/.test(path)||!path.toLowerCase().endsWith('.json'))
    throw Error('只允许清单目录内的相对 JSON 路径');
  return path;
}

function readGroups(rows,losses){
  const groups={};
  for(const row of Array.isArray(rows)?rows:[]){
    if(row?.Target==='Parameter'&&['EyeBlink','LipSync'].includes(row.Name)&&Array.isArray(row.Ids)&&row.Ids.every(i=>typeof i==='string'))
      groups[row.Name]=row.Ids;
    else losses.push('未映射的动作参数组 '+row?.Name);
  }
  return groups;
}

const parse=text=>JSON.parse(text.replace(/^\uFEFF/,''));
export async function collectCubism(manifest,read){
  const refs=manifest?.FileReferences,ours=manifest?.format===exchangeFormat&&manifest.version===1;
  if((manifest?.Version!==3&&!ours)||!refs||typeof refs!=='object'||Array.isArray(refs))
    throw Error('请提供 Version 3 的 model3.json 或 Studio 迁移包');
  const assets=[],losses=[],external=[],cache=new Map();
  async function file(role,path,extra={}){
    try{
      const name=jsonPath(path);
      if(!cache.has(name))cache.set(name,parse(await read(name)));
      assets.push({role,name,data:cache.get(name),...extra});
    }catch(error){losses.push(role+' · '+String(path??'')+' · '+error.message);}
  }
  const saved=entry=>ours?{
    ...entry?.Native!==undefined&&{native:entry.Native},map:entry?.Map,
    groups:entry?.Groups?readGroups(entry.Groups,losses):undefined,
    order:entry?.Order,id:entry?.ClipId,label:entry?.Label??entry?.Name
  }:{};
  if(refs.DisplayInfo)await file('display',refs.DisplayInfo);
  if(refs.Physics)await file('physics',refs.Physics);
  if(refs.Pose)await file('pose',refs.Pose,ours?{settings:manifest.Switches}:{});
  if(ours&&refs.Parameters)await file('parameters',refs.Parameters);
  const motions=refs.Motions??{};
  if(typeof motions!=='object'||Array.isArray(motions))losses.push('动作组格式无效');
  else for(const [group,entries] of Object.entries(motions)){
    if(!Array.isArray(entries)){losses.push('动作组无效 '+group);continue;}
    for(const [index,entry] of entries.entries()){
      const {File,FadeInTime,FadeOutTime,Sound}=entry??{};
      await file('motion',File,{group,index,fadeIn:FadeInTime,fadeOut:FadeOutTime,...saved(entry)});
      if(Sound)external.push({role:'动作配音',file:Sound});
      for(const field of Object.keys(entry??{}))if(!['File','FadeInTime','FadeOutTime','Sound'].includes(field)&&!(ours&&['Map','Order','ClipId','Label','Groups','Native'].includes(field)))
        losses.push('未映射动作字段 '+File+' '+field);
    }
  }
  if(refs.Expressions&&!Array.isArray(refs.Expressions))losses.push('表情列表格式无效');
  else for(const [index,entry] of (refs.Expressions??[]).entries())
    await file('expression',entry?.File,{label:entry?.Name,index,...saved(entry),
      ...ours&&entry?.Duration!=null&&{duration:entry.Duration},...ours&&entry?.TimeKeys!=null&&{timeKeys:entry.TimeKeys},
      ...ours&&entry?.Snapshot!==undefined&&{snapshot:entry.Snapshot}});
  for(const [key,value] of Object.entries(refs)){
    if(['DisplayInfo','Physics','Pose','Motions','Expressions'].includes(key)||ours&&key==='Parameters')continue;
    for(const path of Array.isArray(value)?value:[value])external.push({role:key,file:String(path)});
  }
  if(external.length)losses.push('外部文件只登记引用，不加载模型二进制、贴图或声音');
  for(const key of Object.keys(manifest))if(!['Version','FileReferences','Groups','format','version'].includes(key)&&!(ours&&['Switches','Pendulums','PhysicsSnapshot'].includes(key)))
    losses.push('未转换清单字段 '+key);
  const groups=readGroups(manifest.Groups,losses);
  if(ours)assets.sort((a,b)=>(a.order??-1)-(b.order??-1));
  return {assets,groups,external,losses,...ours&&manifest.Pendulums!==undefined&&{pendulums:manifest.Pendulums},
    ...ours&&manifest.PhysicsSnapshot!==undefined&&{physicsSnapshot:manifest.PhysicsSnapshot}};
}

export async function readExchangeZip(zip,maxBytes=Infinity){
  if(zip.size>maxBytes)throw Error('ZIP 超出读取上限');
  const file=await storedPackage(zip);
  const read=async path=>{
    const entry=await file(path);
    maxBytes-=entry.size;
    if(maxBytes<0)throw Error('ZIP 内容超出读取上限');
    return entry.text();
  };
  const input=parse(await read('assets.json'));
  if(input?.format!==exchangeFormat)throw Error('请使用 Studio 导出的 Cubism 迁移包');
  return collectCubism(input,read);
}

export async function readModelFolder(files,choice){
  const table=new Map();
  for(const file of files){
    const name=file.webkitRelativePath||file.name;
    if(!name.toLowerCase().endsWith('.json'))continue;
    if(table.has(name))throw Error('目录内文件名重复 '+name);
    table.set(name,file);
  }
  const models=[...table.keys()].filter(p=>p.endsWith('.model3.json')&&(!choice||p===choice||p.endsWith('/'+choice)));
  if(models.length!==1)throw Error('目录内需要一份 model3.json，多模型请在映射选项填入 modelFile');
  const [path]=models,prefix=path.slice(0,path.lastIndexOf('/')+1);
  return collectCubism(parse(await table.get(path).text()),name=>{
    const entry=table.get(prefix+name);
    if(!entry)throw Error('所选目录内找不到文件');
    return entry.text();
  });
}
