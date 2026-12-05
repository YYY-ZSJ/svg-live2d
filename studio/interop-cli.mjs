import fs from 'node:fs';
import {resolve} from 'node:path';
import {prepareImport,exportFormat} from './interop.mjs';
import {documentSession} from './model.mjs';

const json=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
try {
  const [op,format,source,...args]=process.argv.slice(2);
  if(!['import','export'].includes(op) || !source || args.length < (op==='import'?2:1))throw Error('用法 import 格式 工程 外部JSON 新工程 [选项JSON] 或 export 格式 工程 导出JSON [选项JSON]');
  const model=json(source),[external,out,opt]=op==='import'?args:[null,...args];
  if([source,external,opt].filter(Boolean).some(p=>resolve(p)===resolve(out)))throw Error('输出必须与输入文件不同');
  const options=opt?json(opt):{},result=op==='import'?prepareImport(model,format,json(external),options):exportFormat(model,format,options);
  if(op==='import')documentSession(model).dispatch(result.command);
  fs.writeFileSync(out,JSON.stringify(op==='import'?model:result.data,null,2),'utf8');
  process.stdout.write(JSON.stringify(result.report,null,2)+'\n');
} catch(e) {console.error(e.message);process.exitCode=1;}
