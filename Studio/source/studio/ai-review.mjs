import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {pack,home} from './storage.mjs';
import {fields} from './ai-cues.mjs';
import {contactPlan} from './audit-contacts.mjs';
import {watchPlan} from './audit-visibility.mjs';
import {indexTree} from './document-read.mjs';
import {weightTimes} from './ai-weights-plan.mjs';
import {sampleSize} from './export-raster.mjs';

function reviewTimes(model,input){
  const {frames,fps,from,to}=input;
  const options={limit:65534,slots:new Set(model.rig.slots?.map(s=>s.id))};
  if(frames===undefined)return weightTimes(model,input,'audit',options);
  if(from!==undefined||to!==undefined||!Number.isFinite(fps)||fps<=0||fps>240||
    !Array.isArray(frames)||frames.length!==2||!frames.every(Number.isSafeInteger)||
    frames[0]<0||frames[0]>frames[1]||frames[1]/fps>model.animation.duration)
    throw Object.assign(Error('frames 要求主轴内的 [首帧,末帧] 和 0 到 240 之间的正 fps，不与 from、to 混用'),{at:'audit.frames'});
  if(frames[0]===frames[1])return [frames[0]/fps];
  // Anchor to the exported frame clock. Key and switch boundaries still apply.
  return weightTimes(model,{from:frames[0]/fps,to:frames[1]/fps,fps},'audit',{...options,hold:[0]});
}

// Keep the same checks and units as studio.auditMotion, including the rendered
// positions of anchors that belong to a mesh rather than a bone.
export function auditScript(model,input){
  const {tolerance,contacts,watch}=fields(input,['from','to','fps','frames','tolerance','contacts','watch'],'audit');
  const times=reviewTimes(model,input);
  const index=contacts?.length||watch!==undefined?indexTree(model.source.svg):undefined;
  const audit=contactPlan({tolerance,contacts},index,model);
  if(watch!==undefined)audit.watch=watchPlan(watch,index,model);
  return {schema:1,commands:[],times,audit};
}

// Visual comparisons use only output frames. The independent motion audit
// still checks author keys and both sides of discontinuities.
export function changePlan(input,{frames,fps},before,after){
  if(input===undefined)return;
  if(!after)throw Error('画面变化需要 do 草案，或 see 加 --compare 旧工程');
  if(!frames)throw Error('画面变化请在 --audit 指定 frames 和 fps');
  if(frames[1]/fps>before.animation.duration)throw Error('画面变化范围超过旧版主轴');
  const {only,minPeak,maxPixels,maxOutside=0,pixels}=fields(input,
    ['only','minPeak','maxPixels','maxOutside','pixels'],'audit.change');
  if(only!==undefined){
    if(!Array.isArray(only)||only.length!==2||!only.every(Number.isSafeInteger)||
      only[0]>only[1]||only[0]<frames[0]||only[1]>frames[1])throw Error('change.only 需要 frames 内的 [首帧,末帧]');
    if(only[0]===frames[0]&&only[1]===frames[1])throw Error('change.only 窗外至少需要一帧可供复核');
  }else if(input.maxOutside!==undefined)throw Error('maxOutside 需要 only 指定允许改动的区间');
  if(!only&&minPeak===undefined&&maxPixels===undefined)throw Error('change 需要 only、minPeak 或 maxPixels');
  if(pixels!==undefined){
    if(!Array.isArray(pixels)||pixels.length!==2)throw Error('change.pixels 需要 [宽,高]');
    sampleSize(...pixels);
  }
  for(const [key,n] of Object.entries({minPeak,maxPixels,maxOutside})){
    if(n!==undefined&&(!Number.isSafeInteger(n)||n<(key==='minPeak'?1:0)))
      throw Error('change.'+key+' 需要整数像素数，minPeak 至少为 1，其余不能为负');
  }
  if(minPeak>maxPixels)throw Error('change.minPeak 不能超过 maxPixels');
  return {frames,fps,only,minPeak,maxPixels,maxOutside,pixels};
}

// Use the same posed material space and solver clock as motion audit, including
// parent forms, skinning, physics, and nonrigid layers.
export function sampleDrawing(model,{bone,point,drawing,from,to,fps},ticks){
  const contact={id:'follow',a:{bone,point},b:drawing};
  const audit={from,to,fps,contacts:[contact]};
  const result=makeSheet(model,null,[],model.view,{audit,auditTimes:ticks,report:true,render:false});
  const positions=new Map();
  for(const frame of result.audit.frames){
    if(frame.time<from||frame.time>to)continue;
    const probe=frame.contacts[0];
    if(!probe){
      const cause=frame.issues.find(r=>r.code==='evaluation-failed'||r.id===contact.id);
      throw Object.assign(Error('无法测量 '+drawing.target+' 在 '+frame.time+' 秒的位置。'+(cause?.reason??'')),{at:'contact.drawing'});
    }
    positions.set(frame.time,probe);
  }
  return positions;
}

export function makeSheet(before,after,times,region,options={}){
  const {audit,matte,stage,automatic=false,report=false,render=true}=options;
  if(stage&&audit?.watch!==undefined)throw Error('watch 仅检查 Studio 原生绘制，请去掉 --stage 并另看外部校样');
  const {change,...motion}=audit??{};
  const script=audit===undefined?undefined:auditScript(after??before,change===undefined?audit:motion);
  const comparison=changePlan(change,motion,before,after);
  if(options.auditTimes)script.times=options.auditTimes;
  else if(report&&script)script.audit.rendering=true;
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-ai-'));
  const file=name=>path.join(dir,name);
  try{
    const pages=(render||comparison)&&after?[before,after]:[after??before];
    for(const [i,model] of pages.entries())
      fs.writeFileSync(file(i?'after.html':'before.html'),pack(model,'player'));
    const spec={times,region:region??before.view,crop:options.crop,paired:pages.length===2,render,script,automatic,report,matte,stage,comparison};
    fs.writeFileSync(file('shots.json'),JSON.stringify(spec));
    const run=spawnSync(process.env.PYTHON??'python',['-B','-X','utf8',path.join(home,'ai_proof.py'),dir],
      {encoding:'utf8',timeout:script?undefined:120000});
    if(run.error)throw run.error;
    if(run.status!==0)throw Error('校样生成失败。'+run.stderr.trim().slice(-300));
    return {bytes:render?fs.readFileSync(file('sheet.png')):undefined,result:JSON.parse(run.stdout),
      audit:report&&script?JSON.parse(fs.readFileSync(file('audit.json'),'utf8')):undefined};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
