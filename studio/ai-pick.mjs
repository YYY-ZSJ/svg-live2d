import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {validateView} from './project-settings.mjs';
import {frameRate} from './scene-model.mjs';
import {sampleSize} from './export-raster.mjs';
import {createFile,home,pack} from './storage.mjs';
import {describeObjects,checkDetail,detailTable} from './ai-objects.mjs';
import {pointWeights} from './ai-weights-query.mjs';
import {fields} from './ai-cues.mjs';

function poseTable(model,{samples,at,pixels},weights,targets){
  const probe=weights&&pointWeights(model,at);
  const extras=['unnamed','behind'].filter(k=>samples.some(s=>s[k]));
  const cols=['point','state','target','skin',...pixels?['stage']:[],...extras];
  if(probe)cols.push('influence');
  const rows=samples.map(sample=>{
    const {point,state,target,skin,stage,behind}=sample;
    for(const layer of [sample,behind]){
      const id=layer?.target??layer?.unnamed?.parent;
      if(id)targets.add(id);
    }
    const row=[point,state,target??null,skin??null];
    if(pixels)row.push(stage);
    for(const key of extras)row.push(sample[key]??null);
    if(probe)row.push(probe(state==='hit'?skin:behind?.skin,stage));
    return row;
  });
  return {at,cols,rows};
}

function paintTable({samples,under,reason,islands},report,targets){
  const cols=under?['point','state','self','visible','front','below','belowAlpha','belowRGB']:
    ['point','state','target','alpha','onWhiteRGB'];
  if(report)cols.push('connectedPixels');
  const rows=samples.map(sample=>{
    const {point,state,alpha}=sample;
    if(under){
      const {self,visible,front,below,rgb}=sample;
      for(const id of [front,below])if(id)targets.add(id);
      return [point,state,self,visible,front,below,alpha,rgb];
    }
    const {target,whiteCompositeRGB,island}=sample;
    if(target)targets.add(target);
    return [point,state,target,alpha,whiteCompositeRGB??null,...report?[islands[island]?.supportPixels??0]:[]];
  });
  return {...under&&{under,reason},cols,rows};
}

function summarize(model,data,detail,report,weights){
  const targets=new Set(data.under?[data.under]:[]);
  const table=data.at===undefined?paintTable(data,report,targets):poseTable(model,data,weights,targets);
  const layers=detail?[...targets].map(id=>({id,kind:'nodes'})):undefined;
  if(layers)describeObjects(model,layers);
  return {revision:model.revision,size:data.size,...table,layers:detail==='table'?detailTable(layers):layers,report};
}

function poseRequest(model,{at,frame,pixels,side,points}){
  if(frame!==undefined){
    if(at!==undefined)throw Error('pick.frame 和 pick.at 只能选一种');
    if(!Array.isArray(frame)||frame.length!==2||!Number.isSafeInteger(frame[0])||frame[0]<0||
      !['number','string'].includes(typeof frame[1]))
      throw Error('pick.frame 需要 [零起帧号,每秒帧数]');
    at=frame[0]/frameRate(frame[1]);
  }
  if(!Number.isFinite(at)||at<0||at>model.animation.duration||frame&&at===model.animation.duration)
    throw Error('pick.at 需要主轴内的秒数，影片帧不能达到片尾');
  let size;
  if(pixels!==undefined){
    if(side!==undefined)throw Error('pick.pixels 和 pick.side 只能选一种');
    if(!Array.isArray(pixels)||pixels.length!==2||!points.every(p=>p.every(Number.isSafeInteger)))
      throw Error('pick.pixels 需要 [画幅宽,画幅高]，点为从零开始的整数像素');
    sampleSize(...pixels);
    size=pixels;
  }else{
    const extent=model.view.slice(2);
    const scale=(side??640)/Math.max(...extent);
    size=extent.map(v=>Math.max(1,Math.round(v*scale)));
  }
  return {at,points,size,pixels:pixels!==undefined};
}

function sampleFrames(name,prepare){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-pick-'));
  try{
    const result=path.join(root,'result.json'),points=path.join(root,'points.json');
    const args=prepare(root,points,result);
    const run=spawnSync(process.env.PYTHON??'python',['-B','-X','utf8',...args],{encoding:'utf8',timeout:120000});
    if(run.error)throw run.error;
    if(run.status!==0)throw Error(name+'采样失败。'+run.stderr.replace(/\s+at .*data:[^\n]+/g,'').trim().slice(-300));
    return fs.readFileSync(result);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
}

// A shot may contain several actors, each covering several requested points.
// Use one offline player, replacing a model only between actor groups.
export function samplePoses(jobs){
  if(!jobs.length)return [];
  return JSON.parse(sampleFrames('姿态',(root,points,result)=>{
    const html=path.join(root,'stage.html');
    const specs=jobs.map(({model,request},i)=>{
      const spec=poseRequest(model,request);
      if(i&&model===jobs[i-1].model)return spec;
      const art={...model,workspace:{mode:'animation',time:0,playing:false},history:{cursor:0,entries:[]}};
      if(!i)fs.writeFileSync(html,pack(art,'player'));
      else{
        spec.file=i+'.json';
        fs.writeFileSync(path.join(root,spec.file),JSON.stringify(art));
      }
      return spec;
    });
    fs.writeFileSync(points,JSON.stringify(specs));
    return [path.join(home,'ai_pick_stage.py'),html,result,points];
  }));
}

export function sampleSource(model,script,data,args=[]){
  return sampleFrames('原画',(root,file,result)=>{
    const project=path.join(root,'project.json');
    fs.writeFileSync(project,JSON.stringify(model));
    fs.writeFileSync(file,JSON.stringify(data));
    return [path.join(home,script),project,result,...args,file];
  });
}

export function pickFile(model,request,options){
  const {points,side=640,detail=false,under,weights}=fields(request,['points','side','detail','under','frame','at','pixels','weights','view'],'pick');
  if(!Array.isArray(points)||!points.length||points.length>24||
    points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))
    throw Error('pick.points 需要 1 至 24 个原画坐标 [x,y]');
  if(!Number.isSafeInteger(side)||side<64||side>2048)throw Error('pick.side 需要 64 至 2048 的整数');
  checkDetail(detail);
  const [option,target]=options;
  if(options.length&&(options.length!==2||option!=='--report'||!target||target.startsWith('-')))
    throw Error('pick 可选 --report 新文件.json，保留可见材料证据');
  if(under!==undefined){
    if(typeof under!=='string'||!under.trim())throw Error('pick.under 需要一个原画绘片 ID');
    if(target)throw Error('下衬检查仅供观察，不能用 --report 写入原画可见材料证据');
  }
  const moving=request.at!==undefined||request.frame!==undefined;
  if(weights!==undefined&&(!moving||typeof weights!=='boolean'))throw Error('pick.weights 为布尔值，需指定 at 或 frame');
  if(moving&&(under!==undefined||target))
    throw Error('姿态命中不能代替原画材料证据，不支持 under 或 --report');
  if(request.pixels!==undefined&&!moving)throw Error('pick.pixels 需指定 at 或 frame');
  if(request.view!==undefined){
    if(!request.pixels)throw Error('pick.view 需同时指定影片像素画幅 pixels');
    model={...model,view:validateView(request.view)};
  }
  if(moving)return summarize(model,samplePoses([{model,request}])[0],detail,undefined,weights);
  if(target&&fs.existsSync(target))throw Error('输出文件已存在 '+target);
  const args=['--side',String(side)];
  if(under)args.push('--under='+under);
  if(target)args.push('--islands');
  const bytes=sampleSource(model,under?'ai_pick_under.py':'source_samples.py',points,[...args,'--points']);
  const result=summarize(model,JSON.parse(bytes),detail,target);
  if(target)createFile(target,bytes);
  return result;
}
