import fs from 'node:fs';
import {resolve,basename} from 'node:path';
import {documentSession} from './model.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {readAsset,outputFormat,readJson,readOptions,maxJson,maxPackage} from './interop-asset-file.mjs';
import {atlasFor,atlasTextures} from './interop-asset-textures.mjs';
import {queryAsset,topics} from './interop-asset-query.mjs';
import {briefReport} from './interop-asset-report.mjs';
import {assetHelp,assetGuide,assetFormats} from './interop-asset-guide.mjs';
import {readExchangeZip} from './cubism-files.mjs';
import {exportMixedMotion} from './interop-asset-bake.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
export {assetHelp,assetGuide};

function checkPaths(out,inputs,legacy){
  if(inputs.filter(Boolean).some(file=>resolve(file)===resolve(out)))throw Error('输出必须与输入文件不同');
  if(!legacy&&fs.existsSync(out))throw Error('只写新文件，目标已存在 '+basename(out));
}

function checkSize(bytes,zip){
  if(bytes>(zip?maxPackage:maxJson))throw Error('输出超过回读上限，请拆分文件后导出');
}

async function writeOutput(out,data,expected,legacy){
  const bytes=data instanceof Blob?Buffer.from(await data.arrayBuffer()):Buffer.from(JSON.stringify(data,null,legacy?2:0));
  if(!legacy){
    const zip=data instanceof Blob;
    if(zip!==/\.zip$/i.test(out)||/\.(?:atlas(?:\.txt)?|moc3|cmo3|skel)$/i.test(out))
      throw Error('迁移包请使用 .zip 后缀，其他内容请写入 JSON');
    checkSize(bytes.length,zip);
  }
  fs.writeFileSync(out,bytes,{flag:legacy?'w':'wx'});
  if(legacy)return;
  const stored=fs.readFileSync(out);
  if(!stored.equals(bytes))throw Error('回读字节不一致 '+basename(out));
  if(expected==='studio')documentSession(readJson(out));
  else{
    const asset=await readAsset(out);
    if(asset.format!==expected)throw Error('回读格式不符 '+asset.format);
    if(expected==='cubism-model3'&&asset.data.losses.length)throw Error('回读清单异常 '+asset.data.losses[0]);
  }
  return {out:basename(out),bytes:bytes.length,verified:expected};
}

function checkReport(report,op,strict){
  const summary=briefReport(report);
  if(!strict||!summary.issues)return {summary,ready:true};
  if(op==='plan'||op==='plan-export')return {summary,ready:false};
  const preview=op==='export'?'plan-export':'plan';
  const first=summary.first[0];
  const reason=[first.at??first.file,first.issue].filter(Boolean).join(' · ');
  throw Object.assign(Error('发现 '+summary.issues+' 项迁移提示，未写文件。'+reason),
    {at:'asset.options.requireClean',hint:'先用 asset '+preview+' 的 issues 主题检查全部提示'});
}

function blocked(format,error,filter){
  const losses=error.losses?.length?error.losses:[error.message];
  const issues=filter[0]==='issues'?filter:[];
  return {format,ready:false,issues:losses.length,...briefReport({losses},issues),...error.at&&{at:error.at,hint:error.hint}};
}

async function previewExport(format,expected,data,report,filter,{summary,ready}){
  const zip=data instanceof Blob;
  const bytes=zip?data.size:Buffer.byteLength(JSON.stringify(data));
  checkSize(bytes,zip);
  if(zip){
    data=await readExchangeZip(data,maxPackage);
    if(data.losses.length)return blocked(format,{losses:data.losses},filter);
  }
  let result=summary;
  if(filter[0])result=filter[0]==='issues'?briefReport(report,filter):queryAsset('',{format:expected,data},filter);
  return {...result,format,ready,bytes,issues:summary.issues};
}

function checkSelection(format,model,options){
  if(options.main&&!['cubism-motion3','cubism-exp3'].includes(format))
    throw Object.assign(Error('当前格式不支持 main:true'),{at:'asset.options.main',hint:'主轴参数直轨可选 motion3 或 exp3'});
  if(options.ids==null||!['cubism-assets','cubism-physics3'].includes(format))return;
  const clips=format==='cubism-assets';
  const items=clips?model.animation.clips:model.rig.pendulums;
  const ids=new Set((items??[]).map(item=>item.id));
  const hint=clips?'用 asset 工程 clips 核对片段 ID':'用 ai 工程 find {"kind":"pendulums"} 核对摆链 ID';
  if(!Array.isArray(options.ids)||options.ids.some(id=>typeof id!=='string'))
    throw Object.assign(Error('ids 需要字符串数组'),{at:'asset.options.ids',hint});
  const losses=options.ids.filter(id=>!ids.has(id)).map(id=>(clips?'找不到片段 ':'找不到摆链 ')+id);
  if(losses.length)throw Object.assign(Error(losses[0]),{at:'asset.options.ids',hint,losses});
}

async function saveExternal({op,model,options,format,out,legacy,filter}){
  if(!legacy){
    const auto=format==='auto';
    format=outputFormat(auto&&out?out:format,auto);
  }else if(format==='auto')format=outputFormat(out);
  let result;
  try{
    if(!legacy)checkSelection(format,model,options);
    if(options.bake!==undefined&&options.bake!==false){
      if(format==='cubism-motion3')result=exportMixedMotion(model,options);
      else if(format==='spine-4.2')result=exportMixedSpine(model,options);
      else throw Object.assign(Error('混合表演烘焙支持 motion3 参数或 Spine 骨轨、事件、修形、附件、双色和绘序'),
        {at:'asset.options.bake',hint:'请选择 motion3、spine，或去掉 bake'});
    }else result=format==='cubism-assets'?await exportAssets(model,options):exportFormat(model,format,options);
  }catch(error){
    if(options.bake&&!error.at){
      error.at='asset.options.bake';
      error.hint??=format==='spine-4.2'?'检查 events、deforms、slots、orders、bones 或用 motion-bake 分段。单精度阶跃超差时，可显式设 bake.snapSteps:true 复核两种时钟':
        '检查选中的参数、事件与时段，超限时请缩短 from、to';
    }
    if(op==='plan-export')return blocked(format,error,filter);
    throw error;
  }
  const {report}=result,data=result.file??result.data;
  const expected=format==='cubism-assets'?'cubism-model3':format;
  const status=checkReport(report,op,!legacy&&options.requireClean);
  if(op==='plan-export')return previewExport(format,expected,data,report,filter,status);
  const saved=await writeOutput(out,data,expected,legacy);
  return legacy?report:{format,...saved,...status.summary};
}

async function applyExternal({op,model,options,format,external,out,legacy,filter}){
  const asset=await readAsset(external,format);
  format=asset.format;
  if(format==='spine-atlas')throw Error('导入入口需要 Spine 4.2 骨架 JSON，图集通过同名文件或 atlas 选项关联');
  let textures;
  if(!legacy&&format==='spine-4.2'){
    const atlas=atlasFor(external,options);
    if(atlas){
      options.textures=await atlasTextures(atlas);
      textures=Object.keys(options.textures).length;
    }
  }
  const session=documentSession(model);
  let result;
  try{result=prepareImport(model,format,asset.data,options);}
  catch(error){
    if(op!=='plan'||!error.losses?.length)throw error;
    return blocked(format,error,filter);
  }
  const {report,command}=result;
  const {summary,ready}=checkReport(report,op,!legacy&&options.requireClean);
  if(command)session.dispatch(command);
  if(op==='plan'){
    const result=filter[0]?briefReport(report,filter):summary;
    return {format,ready:!!command&&ready,textures,issues:summary.issues,...result};
  }
  if(!command)throw Error('没有可导入内容 '+JSON.stringify(legacy?report:briefReport(report)));
  const saved=await writeOutput(out,model,'studio',legacy);
  return legacy?report:{format,...saved,textures,...summary};
}

export async function migrate({op,source,external,out,opt,format='auto',filter=[],legacy=false}){
  if(op==='export'||op==='import')checkPaths(out,[source,external,legacy&&opt],legacy);
  const model=readJson(source);
  if(model?.format!=='svg-live2d.studio')throw Error('请选择 Studio 工程 '+basename(source));
  const options=await readOptions(opt,legacy);
  const args={op,model,options,format,out,filter,legacy};
  if(op==='export'||op==='plan-export')return saveExternal(args);
  return applyExternal({...args,external});
}

export async function assetCommand(args=[]){
  const [op,source,file,...rest]=args;
  if(!op||['help','--help','-h'].includes(op))return assetGuide(source,file);
  if(op==='formats')return assetFormats(source);
  const preview=op==='plan'||op==='plan-export';
  if(!preview&&op!=='import'&&op!=='export')return queryAsset(op,await readAsset(op),args.slice(1));
  if(!source||!file||!preview&&(!rest[0]||rest.length>2))throw Error('用法 '+assetHelp.usage.find(s=>s.startsWith('asset '+op+' ')));
  const out=preview?undefined:rest.shift();
  const opt=preview&&topics.includes(rest[0])?undefined:rest.shift();
  const target=op==='export'||op==='plan-export'?{format:file}:{external:file};
  return migrate({op,source,...target,out,opt:opt==='-'?undefined:opt,filter:rest});
}
