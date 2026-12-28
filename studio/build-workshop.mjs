import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {browserImports,home,pack} from './storage.mjs';
import {documentSession} from './model.mjs';
import {runtimeModel} from './web-runtime.mjs';
import {scriptJson} from './release-document.mjs';
import {readSource} from './face-plan.mjs';
import {prepareEdit} from './ai-task.mjs';
import {workshopRequest} from './workshop-preview.mjs';
import {workshopCases} from './workshop-cases.mjs';
import {downloadScript} from './pack-downloads.mjs';
import {takeLabDocument} from './take-lab.mjs';

const read=name=>fs.readFileSync(path.join(home,name),'utf8');
const write=(dir,name,content)=>fs.writeFileSync(path.join(dir,name),content,{flag:'wx'});

// Only include the exact CC0 drawings used to test the published recipes.
function original(name,assets){
  if(!assets)return;
  const file=path.join(assets,name+'.svg');
  if(!fs.existsSync(file))return;
  const data=fs.readFileSync(file),hash=createHash('sha256').update(data).digest('hex');
  const notes=read('examples/'+name+'/README.md');
  if(!notes.toLowerCase().includes(hash))throw Error('画稿与制作记录不一致 '+name);
  return data;
}

export function buildExercise(dir,entry,assets){
  const {id,file,source,original:art,posed,recipe,patch:edit,alternate,...info}=entry;
  const patch=typeof edit==='string'?JSON.parse(read('examples/'+edit)):edit;
  const data=art?original(art,assets):source??read('examples/'+file);
  if(!data)return;
  const base=file?.endsWith('.json')?'base.svgrig.json':'base.svg';
  const folder=path.join(dir,id);
  fs.mkdirSync(folder);
  write(folder,base,data);
  if(art)write(folder,'README.md',read('examples/'+art+'/README.md'));
  const text=read('examples/'+recipe),request=JSON.parse(text);
  write(folder,'answer.json',text);
  if(posed){
    write(folder,'open.svg',posed);
    request.pin.posed=readSource(path.join(folder,'open.svg'));
  }
  const start=documentSession(readSource(path.join(folder,base)));
  const {draft,result}=prepareEdit(start,request);
  const final=documentSession(JSON.parse(JSON.stringify(draft.model)));
  if(alternate){
    const {label,guide,recipe}=alternate;
    info.alternate={label,guide,patch:JSON.parse(read('examples/'+recipe))};
    const name=info.alternate.patch.reimport?.from;
    if(name){
      if(path.basename(name)!==name||!name.endsWith('.svg'))throw Error('练习换稿需要同目录 SVG');
      write(folder,name,read('examples/'+name));
      info.revision=readSource(path.join(folder,name),{reimport:true});
    }
  }
  for(const trial of [patch,info.alternate?.patch].filter(Boolean))
    if(!prepareEdit(final,workshopRequest(info,trial)).result.changed)throw Error(id+' 局部返修未产生变化');
  write(folder,'project.svgrig.json',JSON.stringify(final.model));
  write(folder,'editor.html',pack(final.model,'editor'));
  write(folder,'player.html',pack(final.model,'release'));
  return {id,...info,base,paired:!!posed,patch,start:runtimeModel(start.model),complete:final.model,
    commands:result.commands,steps:JSON.parse(text)};
}

export function buildWorkshop(out,assets){
  const dir=path.join(out,'workshop');
  fs.mkdirSync(dir);
  execFileSync(process.env.PYTHON??'python',['-B','-X','utf8',path.join(home,'release_source.py'),path.resolve(out)]);
  const entries=workshopCases().map(entry=>buildExercise(dir,entry,assets)).filter(Boolean);
  const downloads=entries.flatMap(({id,base,paired,revision})=>
    [base,'answer.json','project.svgrig.json',...(paired?['open.svg']:[]),...(revision?[revision.source.name]:[])].map(name=>id+'/'+name));
  write(dir,'take-lab.html',takeLabDocument());
  write(dir,'index.html',read('workshop.html').replace('/*__STYLE__*/',()=>read('workshop.css'))
    .replace('__DOWNLOADS__',()=>downloadScript(dir,downloads))
    .replace('__IMPORTS__',()=>browserImports('workshop-page.mjs')).replace('__CASES__',()=>scriptJson(entries)));
  return entries.map(({id,commands})=>({id,commands}));
}
