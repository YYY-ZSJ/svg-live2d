import fs from 'node:fs';
import path from 'node:path';
import {documentSession} from './model.mjs';
import {aiGuide} from './ai-guide.mjs';
import {findItems,projectBrief,sampleItems} from './ai-query.mjs';

function json(source){
  if(!source)throw Error('缺少 JSON 请求。可以内联、写文件或通过 - 从标准输入读取');
  const raw=source.trimStart().startsWith('{')?source:fs.readFileSync(source==='-'?0:source,'utf8');
  try{return JSON.parse(raw.replace(/^\uFEFF/,''));}
  catch{throw Error('JSON 格式有误，请检查请求或工程文件');}
}

function auditOption(args,file,arg){
  const at=args.indexOf('--audit');
  if(at<0)return;
  const source=args[at+1];
  if(!source||source.startsWith('--')){args.splice(at,1);return {};}
  if(source==='-'&&(file==='-'||arg==='-'))throw Error('审片请求不能重复使用标准输入');
  args.splice(at,2);
  return json(source);
}

async function parameterMotion(model,request,options){
  const [flag,out]=options;
  if(options.length&&(flag!=='--out'||options.length!==2||!out||out.startsWith('-')||!/.+\.json$/i.test(out)))
    throw Error('motion 仅接受 --out 新动作.json。省略即可试算');
  if(out&&fs.existsSync(out))throw Error('输出文件已存在 '+out);
  const {exportParameterMotion}=await import('./motion-export.mjs');
  const {data,report}=exportParameterMotion(model,request);
  if(!out)return {mode:'preview',...report};
  const {createFile}=await import('./storage.mjs');
  createFile(out,JSON.stringify(data)+'\n');
  return {mode:'saved',out,...report};
}

export async function runAI(args){
  let [file,op,arg,...options]=args;
  if(!file||file==='help'||file==='--help')return aiGuide(...args.slice(1));
  const sheetOnly=op==='find'&&['--sheet','--brief'].includes(arg);
  if(sheetOnly||(op==='see'||op==='motion')&&arg?.startsWith('--')){options.unshift(arg);arg=undefined;}
  if(!['do','see','find','pick','motion'].includes(op)&&options.length>(op==='take'?1:0))throw Error('多余的选项 '+options.at(-1));
  if(op==='take'&&options[0]==='-'&&(file==='-'||arg==='-'))throw Error('工程、录制和筛查请求只能有一个使用标准输入');
  if(file==='-'&&arg==='-')throw Error('工程和请求不能同时占用标准输入');
  if(op==='issues')return (await import('./ai-issues.mjs')).readIssues(json(file),arg?json(arg):{});
  const svg=/\.svg$/i.test(file);
  if(svg&&options.includes('--apply'))throw Error('SVG 原稿只读。用 --out 另存独立 Studio 工程');
  const session=documentSession(svg?(await import('./face-plan.mjs')).readSource(file):json(file));
  if(!op)return projectBrief(session.model);
  if(op==='find'){
    const query=arg?.trimStart().startsWith('{')||arg==='-'||arg?.endsWith('.json')&&fs.existsSync(arg)?json(arg):{q:arg??''};
      if(options.length||query?.pages!==undefined)
        return (await import('./ai-part-sheet.mjs')).findSheet(session.model,arg?query:undefined,options);
    return findItems(session.model,query);
  }
  if(op==='motion')return parameterMotion(session.model,arg?json(arg):{},options);
  if(op==='pick')return (await import('./ai-pick.mjs')).pickFile(session.model,json(arg),options);
  const audit=auditOption(options,file,arg);
  if(op==='see')return (await import('./ai-output.mjs')).seeFile(file,session.model,arg?json(arg):{},options,audit);
  if(op==='weights')return (await import('./ai-weights.mjs')).queryWeights(session.model,json(arg));
  if(op==='contact'){
    const input=json(arg),sample=input?.drawing===undefined?undefined:(await import('./ai-review.mjs')).sampleDrawing;
    return (await import('./ai-contact.mjs')).queryContact(session.model,input,sample);
  }
  if(op==='take')return (await import('./take-review.mjs')).reviewTake(session.model,json(arg),options.length?json(options[0]):{});
  if(op==='sample')return sampleItems(session.model,json(arg));
  if(op==='do'){
    const request=json(arg);
    const folder=arg==='-'||arg.trimStart().startsWith('{')?process.cwd():path.dirname(path.resolve(arg));
    if(typeof request?.marks?.report==='string'){
      try{request.marks.report=json(path.resolve(folder,request.marks.report));}
      catch(error){error.at='marks.report';throw error;}
    }
    for(const [part,key] of [['reimport','from'],['pin','posed']]){
      const spec=request?.[part];
      if(typeof spec?.[key]!=='string')continue;
      const {readSource}=await import('./face-plan.mjs');
      try{
        const reimport=part==='reimport';
        if(reimport&&!/\.svg$/i.test(spec[key]))throw Error('换稿需要本地分层 SVG');
        spec[key]=readSource(path.resolve(folder,spec[key]),{reimport});
      }catch(error){error.at=part+'.'+key;throw error;}
    }
    for(const name of ['transfer','keys']){
      const spec=request?.[name];
      if(typeof spec?.from!=='string')continue;
      try{spec.from=json(path.resolve(folder,spec.from));}
      catch(error){
        error.at=name+'.from';
        error.hint='请提供本地 JSON 文件，相对路径从请求文件所在目录解析';
        throw error;
      }
    }
    if(request?.performance!==undefined){
      const {loadPerformance}=await import('./performance-files.mjs');
      request.performance=loadPerformance(request.performance,arg);
    }
    return (await import('./ai-output.mjs')).editFile(file,session,request,options,audit);
  }
  throw Error('请使用 see、find、pick、issues、sample、take、motion、weights、contact 或 do。用 ai help 查用法');
}
