import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {buildExercise} from '../build-workshop.mjs';
import {browserImports,home,pack} from '../storage.mjs';
import {scriptJson} from '../release-document.mjs';
import {documentSession} from '../model.mjs';
import {prepareEdit} from '../ai-task.mjs';
import {findItems} from '../ai-query.mjs';
import {deskCases} from './cases.mjs';
import {sameDrawing} from './compare.mjs';

const read=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8');
const write=(dir,name,data)=>fs.writeFileSync(path.join(dir,name),data,{flag:'wx'});
const sha=data=>createHash('sha256').update(data).digest('hex');
const edit=(model,request)=>prepareEdit(documentSession(model),request).draft.model;

function restoreLid(steps){
  const show=steps.ops.find(o=>o.value?.id==='lid-show');
  const {id,attrs}=steps.ops.find(o=>o.id==='lid-accent');
  return {ops:[show],paint:[{id,attrs:{d:attrs.d}}],region:[53,85,104,36],times:[1.25,1.266,1.29,1.4]};
}

function movie(dir,assets,entry,render){
  if(!render){
    const clip=fs.readFileSync(path.join(assets,entry.original+'.mp4'));
    if(sha(clip)!==entry.movieHash)throw Error('成片和档案摘要不同，可用 --render 从已核对的原画重做 '+entry.id);
    write(dir,'film.mp4',clip);
    return;
  }
  const [width,height,fps]=entry.movieSize;
  const variant=(entry.movieVersion==='after')!==Boolean(entry.reverse);
  const project=variant?'variant.svgrig.json':'project.svgrig.json';
  console.error('重绘',entry.title,entry.movieVersion==='after'?'改后':'改前',width,height,fps);
  execFileSync(process.execPath,[path.join(home,'cli.mjs'),'export-media',project,'film.mp4',
    '--width',String(width),'--height',String(height),'--fps',String(fps),'--supersample','2'],
    {cwd:dir,windowsHide:true,stdio:['ignore','pipe','inherit']});
}

function buildCard(out,assets,entry){
  const built=buildExercise(out,entry,assets);
  if(!built)throw Error('缺少 '+entry.original+'.svg');
  const {id,complete,steps,patch,commands}=built;
  const start={...built.start,history:{cursor:0,entries:[]},provenance:complete.provenance};
  const dir=path.join(out,id),other=edit(complete,patch);
  const before=entry.reverse?other:complete,after=entry.reverse?complete:other;
  const repair=entry.reverse?restoreLid(steps):patch;
  const query=findItems(before,entry.query);
  if(!query.total||query.missing||query.items?.some(row=>row.pointError))
    throw Error(id+' 局部查询未命中');
  if(sameDrawing(before,after)||!sameDrawing(edit(before,repair),after)||!sameDrawing(edit(start,steps),complete))
    throw Error(id+' 画稿或局部配方重放不一致');
  write(dir,'variant.svgrig.json',JSON.stringify(other));
  write(dir,'variant-editor.html',pack(other,'editor'));
  write(dir,'repair.json',JSON.stringify(repair));
  write(dir,'query.json',JSON.stringify(entry.query));
  for(const file of entry.records??[])write(dir,file,read('../examples/'+entry.original+'/'+file));
  const raw=fs.readFileSync(path.join(dir,'base.svg'),'utf8');
  const text=fs.readFileSync(path.join(dir,'answer.json'),'utf8');
  const {name,title,technique,credit,origin,at,focus,tint,markers,goal,issue,fix,check,costs,note,movieSize,movieVersion,reverse}=entry;
  return {id,name,title,technique,credit,origin,at,focus,tint,markers,goal,issue,fix,check,costs,note,movieSize,movieVersion,reverse,
    start,before,after,steps,repair,query:entry.query,commands,raw,text};
}

function build(out,assets,render){
  const entries=deskCases({parrot:fs.existsSync(path.join(assets,'artist-parrot.svg'))});
  for(const {original} of entries){
    for(const ext of render?['.svg']:['.svg','.mp4']){
      if(!fs.existsSync(path.join(assets,original+ext)))throw Error('缺少素材 '+original+ext);
    }
  }
  fs.mkdirSync(out);
  const cards=entries.map(entry=>buildCard(out,assets,entry));
  for(const entry of entries)movie(path.join(out,entry.id),assets,entry,render);
  const imports=browserImports('art-desk/page.mjs','film-review.mjs','workshop-preview.mjs','model.mjs','ai-task.mjs','ai-query.mjs','stream-view.mjs');
  const html=read('index.html').replace('/*__STYLE__*/',()=>read('../workshop.css')+'\n'+read('desk.css'))
    .replace('__CARDS__',()=>scriptJson(cards)).replace('__IMPORTS__',()=>imports);
  write(out,'LICENSE.txt',fs.readFileSync(path.resolve(home,'../LICENSE')));
  write(out,'README.md',read('README.md'));
  write(out,'index.html',html);
  console.log(JSON.stringify({cards:cards.map(x=>x.id),bytes:Buffer.byteLength(html)}));
}

const [out,assets,flag,...rest]=process.argv.slice(2);
if(!out||!assets||rest.length||flag!==undefined&&flag!=='--render')
  throw Error('用法为 node studio/art-desk/build.mjs 新目录 素材目录 [--render]');
build(out,assets,flag==='--render');
