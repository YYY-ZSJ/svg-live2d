import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {home} from './storage.mjs';
import {exportScene} from './scene-export.mjs';
import {shotStart} from './scene-model.mjs';
import {sceneIndex} from './scene-recipe.mjs';

export function shotProofFrames(film,focus,detail){
  if(focus?.frame!==undefined||focus?.absolute!==undefined||focus?.pick!==undefined)return [detail.absolute];
  if(detail?.matches&&!detail.matches.length)throw Error('没有匹配项可生成校样');
  let index;
  if(focus?.shot!==undefined)index=sceneIndex(film.shots,focus.shot,'幕');
  else if(film.shots.length===1)index=0;
  else if(!detail?.next&&!focus?.cursor){
    const refs=(detail?.matches??[detail]).flatMap(r=>r?.shots??(r?.shot===undefined?[]:[r.shot]));
    if(new Set(refs).size===1)index=refs[0];
  }
  if(index===undefined)throw Error('校样需要唯一命中一幕，请指定 focus.shot');
  const first=shotStart(film,index),length=film.shots[index].frames;
  return [...new Set([first,first+Math.floor(length/2),first+length-1])];
}

function comparison({absolute,impact,samples}){
  return {frame:absolute,...impact,samples:samples.map(({stage,candidates})=>({
    stage,actors:candidates.map(({shot,actor})=>[shot,actor])
  }))};
}

function addImpact(focus,{rows,actors}){
  if(!Array.isArray(rows)||rows.length!==focus.samples.length)throw Error('合成对比取点数量不符');
  const samples=focus.samples.map((sample,i)=>{
    const {rgba,deltas}=rows[i];
    if(deltas.length!==sample.candidates.length)throw Error('合成对比候选数量不符');
    const candidates=sample.candidates.map((c,j)=>({...c,delta:deltas[j]}));
    return {...sample,rgba,candidates};
  });
  return {...focus,impact:{...focus.impact,actors},samples};
}

export function sceneProof(film,frames=[],focus){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-shots-'));
  try{
    exportScene(film,path.join(dir,'scene.html'));
    const args=['-B','-X','utf8',path.join(home,'scene_sheet.py'),dir,...frames.map(String)];
    if(focus)args.push('--impact');
    const input=focus?JSON.stringify(comparison(focus)):undefined;
    const result=spawnSync(process.env.PYTHON??'python',args,{encoding:'utf8',input});
    if(result.error)throw result.error;
    if(result.status!==0)throw Error('分场校样生成失败。'+result.stderr.trim().slice(-400));
    return {sheet:frames.length?fs.readFileSync(path.join(dir,'sheet.png')):undefined,
      focus:focus?addImpact(focus,JSON.parse(result.stdout)):undefined};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}

export function sceneSheet(film,frames){
  return sceneProof(film,frames).sheet;
}
