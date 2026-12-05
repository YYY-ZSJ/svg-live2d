import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const execute=promisify(execFile);
const program=fileURLToPath(new URL('./vision_structure.py',import.meta.url));
const analyzers={
  'structure.vision':program,'structure.reviewPaint':fileURLToPath(new URL('./vision_review.py',import.meta.url)),
  'structure.nativeMeasure':fileURLToPath(new URL('./vision_native_orders.py',import.meta.url))
};
async function inWorkspace(run) {
  const scratch=await fs.mkdtemp(path.join(os.tmpdir(),'svg-studio-vision-'));
  try{return await run(scratch);}
  finally {await fs.rm(scratch,{recursive:true,force:true});}
}
const runVision=(args,script=program)=>execute(process.env.PYTHON??'python',['-B','-X','utf8',script,...args],{windowsHide:true,maxBuffer:1024*1024});
export function analyzeSnapshot(model,operation='structure.vision') {
  if(!Object.hasOwn(analyzers,operation))throw Error('未知分析操作');
  return inWorkspace(async scratch=>{
    const project=path.join(scratch,'source.json'),candidate=path.join(scratch,'candidate.json');
    await fs.writeFile(project,JSON.stringify(model),'utf8');
    await runVision([project,candidate],analyzers[operation]);
    return JSON.parse(await fs.readFile(candidate,'utf8'));
  });
}
export function reconstructRaster({data,title,maxSide=640}) {
  if(typeof data!=='string'||!data.length||typeof title!=='string'||!title.trim()||!Number.isSafeInteger(maxSide)||maxSide<64||maxSide>4096)throw Error('图片、工程名称或采样边长无效');
  return inWorkspace(async scratch=>{
    const input=path.join(scratch,'input.png'),project=path.join(scratch,'project.json'),candidate=path.join(scratch,'candidate.json');
    await fs.writeFile(input,Buffer.from(data,'base64'));
    await runVision([input,candidate,'--raster','--max-side',String(maxSide),'--project',project]);
    const model=JSON.parse(await fs.readFile(project,'utf8'));
    model.title=title.trim();
    return model;
  });
}
