import fs from 'node:fs';
import {createFile} from '../storage.mjs';
import {takeLabDocument} from '../take-lab.mjs';

const read=file=>file===undefined?undefined:JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
try{
  const [output,actor,frames,...extra]=process.argv.slice(2);
  if(!output||extra.length||!output.toLowerCase().endsWith('.html'))
    throw Error('node studio/examples/take-lab.mjs 新页面.html [角色.svgrig.json [录制.json]]');
  const html=takeLabDocument(read(actor),read(frames));
  createFile(output,html);
  console.log(JSON.stringify({file:output,bytes:Buffer.byteLength(html)}));
}catch(error){
  process.exitCode=1;
  console.error(JSON.stringify({ok:false,error:error.message,at:error.at}));
}
