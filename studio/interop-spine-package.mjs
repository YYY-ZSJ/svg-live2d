import {linkedMesh} from './interop-spine-links.mjs';
import {geometric} from './interop-spine-geometry.mjs';
import {indexTree} from './model.mjs';
import {writeSpine} from './interop-spine.mjs';
import {sequenceZip} from './export-zip.mjs';
import {writeAtlas} from './spine-atlas.mjs';
import {addSpineFiles,describeAtlas} from './spine-package.mjs';

function sources(model,data){
  const index=indexTree(model.source.svg),meta=model.interop?.['spine-4.2'];
  const entries=new Map(),paths=new Set();
  for(const skin of data.skins){
    const outfit=meta?.variants?.find(v=>v.name===skin.name);
    for(const [slot,choices] of Object.entries(skin.attachments)){
      const def=model.rig.slots.find(s=>s.id===slot);
      for(const [key,a] of Object.entries(choices)){
        if(geometric(a))continue;
        const target=def.choices[outfit?.choices?.[slot]?.[key]??key];
        const name=a.path??a.name??key;
        if(typeof name!=='string'||name.split('/').some(s=>!s||s.trim()!==s||s==='.'||s==='..'||/[<>:"\\|?*\u0000-\u001f]/.test(s)))
          throw Error('贴图名称无法写入图集 '+name);
        const node=index.get(target),uri=node?.[1].href??node?.[1]['xlink:href'];
        const image=model.resources?.[uri];
        if(node?.[0]!=='image'||image?.mime!=='image/png')throw Error(target+' 缺少分件 PNG，矢量部件可用可编辑骨架导出');
        if(entries.has(name)){
          if(entries.get(name).image.sha256!==image.sha256)throw Error('同名贴图的图像不同 '+name);
          continue;
        }
        if(paths.has(name.toLowerCase()))throw Error('贴图文件名仅大小写不同 '+name);
        const attachment=linkedMesh(a)?data.skins.find(s=>s.name===(a.skin??'default'))?.attachments[slot]?.[a.parent]:a;
        if(!attachment)throw Error(slot+'/'+key+' 的图集预览缺少父网格');
        paths.add(name.toLowerCase());entries.set(name,{image,attachment});
      }
    }
  }
  if(!entries.size)throw Error('工程没有可重打包的 Spine 贴图');
  return entries;
}

export async function packExchange(model,options){
  const {data,report}=writeSpine(model,options),zip=sequenceZip(),parts=[];
  try{
    for(const [name,{image,attachment}] of sources(model,data)){
      const bytes=Uint8Array.from(atob(image.data),c=>c.charCodeAt(0));
      const file=new Blob([bytes],{type:'image/png'}),tile=await createImageBitmap(file);
      parts.push({tile,region:{name,width:tile.width,height:tile.height},mesh:attachment.type==='mesh'?{attachment}:null});
      await zip.add('sources/'+name+'.png',file);
    }
    const atlas=await writeAtlas(parts,zip,{atlasSize:options.atlasSize??4096,pma:options.pma===true});
    data.skeleton.images='sources/';
    report.losses=report.losses.filter(s=>!s.startsWith('JSON 引用外部图集'));
    report.atlas=atlas;
    await addSpineFiles(zip,{'skeleton.json':JSON.stringify(data),'skeleton.atlas':describeAtlas(atlas),
      'exchange-report.json':JSON.stringify(report,null,2)});
    return {report,file:zip.finish()};
  }finally{for(const part of parts)part.tile.close();}
}
