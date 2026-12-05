import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const execute=promisify(execFile);
const program=fileURLToPath(new URL('./vision_structure.py',import.meta.url));
export async function analyzeSnapshot(model) {
  const scratch=await fs.mkdtemp(path.join(os.tmpdir(),'svg-studio-vision-'));
  try{
    const project=path.join(scratch,'source.json'),candidate=path.join(scratch,'candidate.json');
    await fs.writeFile(project,JSON.stringify(model),'utf8');
    await execute(process.env.PYTHON??'python',['-B','-X','utf8',program,project,candidate],{windowsHide:true,maxBuffer:1024*1024});
    return JSON.parse(await fs.readFile(candidate,'utf8'));
  } finally {await fs.rm(scratch,{recursive:true,force:true});}
}
