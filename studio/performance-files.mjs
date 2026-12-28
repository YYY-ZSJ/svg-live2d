import fs from 'node:fs';
import path from 'node:path';

// Browser requests supply frames, cues and WAV data directly. Only this Node
// adapter opens files, all relative to the request document.
export function loadPerformance(spec,arg='-'){
  const inline=arg==='-'||arg.trimStart().startsWith('{');
  const base=inline?process.cwd():path.dirname(path.resolve(arg));
  if(!spec||typeof spec!=='object'||Array.isArray(spec))throw Error('performance 需要对象');
  const result={...spec};
  for(const [kind,key] of Object.entries({recording:'frames',mouth:'cues',voice:'data'})){
    const part=spec[kind];
    if(!part||!Object.hasOwn(part,'file'))continue;
    try{
      const {file,...settings}=part;
      if(!file||typeof file!=='string'||Object.hasOwn(settings,key))throw Error('请只指定 file 或 '+key);
      const source=path.resolve(base,file);
      if(kind==='voice')settings.data=fs.readFileSync(source,'base64');
      else{
        const text=fs.readFileSync(source,'utf8').replace(/^\uFEFF/,'');
        settings[key]=kind==='recording'?JSON.parse(text):text;
      }
      result[kind]=settings;
    }catch(error){error.at='performance.'+kind+'.file';throw error;}
  }
  return result;
}
