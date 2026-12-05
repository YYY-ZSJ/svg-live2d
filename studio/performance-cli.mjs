import fs from 'node:fs';
import path from 'node:path';
import {mutateFile} from './storage.mjs';
import {voiceTakeCommand} from './performance-clips.mjs';

try{
  const [project,wav,parameter,id='dialogue',start='0',settings='{}']=process.argv.slice(2);
  if(!project||!wav||!parameter)throw Error('用法：node studio/performance-cli.mjs 工程 WAV 口型参数 [片段ID] [开始秒] [包络设置JSON]');
  const model=JSON.parse(fs.readFileSync(project,'utf8')),data=fs.readFileSync(wav).toString('base64');
  const cmd=voiceTakeCommand(model,{id,parameter,uri:'audio/'+path.basename(wav),data,start:Number(start),settings:JSON.parse(settings)});
  const result=mutateFile(project,cmd);console.log(JSON.stringify({...result,clip:id,parameter,start:Number(start)}));
}catch(e){console.error(e.message);process.exitCode=1;}
