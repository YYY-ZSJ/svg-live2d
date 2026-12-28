import fs from 'node:fs';
import path from 'node:path';
import {findItems} from './ai-query.mjs';
import {sampleSource} from './ai-pick.mjs';
import {createFile} from './storage.mjs';

const pageSize=12,maxPages=4;

function checkOutput(file){
  if(fs.lstatSync(file,{throwIfNoEntry:false}))throw Error('输出文件已存在 '+file);
}

function sheetOptions(args){
  const brief=args.includes('--brief');
  const rest=args.slice();
  if(brief)rest.splice(rest.indexOf('--brief'),1);
  const [flag,file]=rest;
  if(rest.length!==2||flag!=='--sheet'||file.startsWith('-')||!/.+\.png$/i.test(file))
    throw Error('find 出分件图用 --sheet 新文件.png，可加 --brief');
  checkOutput(file);
  if(!fs.statSync(path.dirname(file),{throwIfNoEntry:false})?.isDirectory())throw Error('找不到输出目录 '+path.dirname(file));
  return {brief,file};
}

function pageAddresses(result,unnamed){
  const {parts,rows,items,cols}=result;
  if(unnamed)return rows.map(([at,tag])=>({parent:parts,at,tag}));
  const idColumn=cols?.indexOf('id');
  return items?items.map(({id})=>({id})):rows.map(row=>({id:row[idColumn]}));
}

function indexPage({revision,parts,total,next,missing,unnamed,css},layers,anonymous){
  const labels=anonymous?{cols:['at','tag'],rows:layers.map(({at,tag})=>[at,tag])}:{ids:layers.map(({id})=>id)};
  return {revision,parts,total,...labels,next,missing,unnamed,css};
}

// A later target can appear while the browser is working. Remove only files
// created by this call that have not since been replaced or edited.
function publishPages(pages,rendered){
  if(rendered.length!==pages.length)throw Error('分件图页数与查询不一致');
  const written=new Map();
  try{
    for(const [i,{sheet}] of pages.entries()){
      const {png,labels}=rendered[i];
      const data=Buffer.from(png,'base64');
      if(data.toString('ascii',1,4)!=='PNG')throw Error('分件图输出无效 '+sheet);
      if(labels.length)pages[i].labels=labels;
      createFile(sheet,data);
      written.set(sheet,fs.lstatSync(sheet,{bigint:true}));
    }
  }catch(error){
    for(const [file,before] of written){
      const now=fs.lstatSync(file,{bigint:true,throwIfNoEntry:false});
      if(now&&['dev','ino','size','mtimeNs'].every(k=>now[k]===before[k]))fs.unlinkSync(file);
    }
    throw error;
  }
}

function multipleSheets(model,{pages:count,...filters},file,brief){
  if(!Number.isInteger(count)||count<1||count>maxPages)throw Error('pages 为 1 至 '+maxPages+' 的整数');
  if(Object.keys(filters).every(k=>['cursor','limit','unnamed'].includes(k)))filters.parts=true;
  const search={kind:'nodes',limit:pageSize,cursor:0,...filters};
  const pages=[],jobs=[];
  let summary;
  for(let i=0;i<count;i++){
    const {cursor}=search,result=findItems(model,search);
    const {revision,parts,total,next,missing,unnamed,css,unresolved,behind,hint,...detail}=result;
    summary={revision,parts,total,pages,next,missing,unnamed,css,unresolved,...!brief&&{behind,hint}};
    const layers=pageAddresses(result,search.unnamed);
    if(!layers.length)break;
    const sheet=i?file.slice(0,-4)+'-'+String(i+1).padStart(2,'0')+file.slice(-4):file;
    if(i)checkOutput(sheet);
    pages.push({sheet,range:[cursor,cursor+layers.length-1],...!brief&&detail});
    jobs.push({start:cursor,layers});
    if(next===undefined)break;
    search.cursor=next;
  }
  if(jobs.length)publishPages(pages,JSON.parse(sampleSource(model,'ai_part_sheet.py',{pages:jobs})));
  return summary;
}

export function findSheet(model,query={parts:true,limit:pageSize},args){
  const {file,brief}=sheetOptions(args);
  if(query?.wear!==undefined)throw Error('试穿请用 do 的 outfit.use 加 --sheet 试穿.png。分件图只显示静止原画');
  if(!query||typeof query!=='object'||Array.isArray(query)||query.kind!==undefined&&query.kind!=='nodes'||
    query.select!==undefined||query.forms!==undefined||query.contours!==undefined)
    throw Error('分件图仅显示原画图层，请用 parts、ids、关键词或区域查询');
  if(query.pages!==undefined)return multipleSheets(model,query,file,brief);
  const result=findItems(model,{kind:'nodes',...query});
  const layers=pageAddresses(result,query.unnamed);
  const page=brief?indexPage(result,layers,query.unnamed):result;
  if(!layers.length)return {...page,sheet:null};
  const data=sampleSource(model,'ai_part_sheet.py',layers);
  createFile(file,data);
  return {...page,sheet:file};
}
