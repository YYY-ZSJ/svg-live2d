import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pack} from './storage.mjs';
import {blankProject} from './project-settings.mjs';

function asset(file,expected){
  const data=fs.readFileSync(file);
  if(createHash('sha256').update(data).digest('hex')!==expected)throw Error('离线依赖与核验版本不一致 '+path.basename(file));
  return data;
}

function decoder(assets){
  if(!assets)throw Error('用法 node cli.mjs psd-editor 新页面.html 依赖目录');
  const vendor=path.join(assets,'node_modules'),read=(name,f)=>fs.readFileSync(path.join(vendor,name,f),'utf8');
  const js=asset(path.join(vendor,'ag-psd/dist/bundle.js'),'c9faa0df30ee75fad48054bbf494db9ce495a965caa396429c0bcd88434abaac');
  const apache=asset(path.join(assets,'apache-2.0.txt'),'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30');
  const licenses=['ag-psd','base64-js','pako'].map(name=>
    name+' '+JSON.parse(read(name,'package.json')).version+'\n'+read(name,'LICENSE'));
  licenses.push(apache.toString('utf8'));
  return '<script id="psd-decoder" src="data:text/javascript;base64,'+js.toString('base64')+'"></script>'+
    '<script type="application/json" id="psd-licenses">'+JSON.stringify(licenses.join('\n\n')).replaceAll('<','\\u003c')+'</script>';
}

function writePage(file,extra,entry){
  const model=blankProject('从分层 PSD 开始',800,800);
  const html=pack(model,'editor',false,[entry]).replace('</head>',()=>extra+'</head>');
  fs.writeFileSync(file,html,{flag:'wx'});
}

export function exportPsdReview(file,assets){
  writePage(file,assets?decoder(assets):'','psd-review.mjs');
}

export function exportPsdEditor(file,assets){
  writePage(file,decoder(assets),'psd-panel.mjs');
  return {file,decoder:'ag-psd 34.2.8'};
}
