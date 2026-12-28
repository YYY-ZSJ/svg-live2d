import {migrate} from './interop-asset.mjs';

try {
  const [op,format,source,...args]=process.argv.slice(2);
  if(!['import','export'].includes(op)||!source||args.length<(op==='import'?2:1))
    throw Error('用法 import 格式 工程 外部JSON 新工程 [选项JSON] 或 export 格式 工程 导出JSON [选项JSON]');
  const [external,out,opt]=op==='import'?args:[null,...args];
  const report=await migrate({op,format,source,external,out,opt,legacy:true});
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
} catch(e) {console.error(e.message);process.exitCode=1;}
