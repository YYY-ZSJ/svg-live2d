import fs from 'node:fs';
import path from 'node:path';
import {documentSession} from './model.mjs';
import {createFile,mutateFile,pack} from './storage.mjs';
import {reviewRegion} from './ai-objects.mjs';
import {fields} from './ai-cues.mjs';
import {prepareEdit,reviewFrames} from './ai-task.mjs';
import {makeSheet,sampleDrawing} from './ai-review.mjs';

function destinations(file,args,reading=false,audit){
  const outputs={},used=new Set(),key=f=>process.platform==='win32'?path.resolve(f).toLowerCase():path.resolve(f);
  let apply=false,brief=false,compare,matte,stage;
  for(let i=0;i<args.length;i++){
    const flag=args[i];
    if(!reading&&flag==='--apply'&&!apply){apply=true;continue;}
    if(flag==='--brief'&&!brief){brief=true;continue;}
    const name=flag.slice(2),target=args[++i];
    if(flag==='--stage'&&!stage){
      if(!target||target.startsWith('--')||!/.+\.html?$/i.test(target)||!fs.statSync(target,{throwIfNoEntry:false})?.isFile())
        throw Error('--stage 需要可信的本机单文件 HTML 校样页');
      stage=path.resolve(target);continue;
    }
    if(flag==='--matte'&&!matte){
      if(!['white','dark','both','checker','alpha'].includes(target))throw Error('--matte 需要 white、dark、both、checker 或 alpha');
      matte=target;
      continue;
    }
    if(reading&&flag==='--compare'&&!compare){
      if(!target||target.startsWith('--')||target==='-')throw Error('--compare 需要旧版工程或 SVG 文件名');
      compare=target;continue;
    }
    const allowed=reading?['--sheet','--report']:['--out','--commands','--sheet','--html','--player','--report'];
    if(!allowed.includes(flag)||outputs[name])
      throw Error('选项无效或重复 '+flag);
    if(!target||target.startsWith('--')||target==='-')throw Error(flag+' 需要新文件名');
    if(fs.existsSync(target)||used.has(key(target)))throw Error('输出文件已存在或路径重复 '+target);
    if(!fs.statSync(path.dirname(target),{throwIfNoEntry:false})?.isDirectory())throw Error('找不到输出目录 '+path.dirname(target));
    outputs[name]=target;
    used.add(key(target));
  }
  if(apply&&(outputs.out||file==='-'||!fs.existsSync(file)))throw Error('--apply 需要工程文件，不能与 --out 并用');
  if(apply&&['.lock','.bak'].some(s=>used.has(key(file+s))))throw Error('输出不能占用工程锁或备份路径');
  if(reading&&!outputs.sheet&&(audit===undefined||compare&&audit?.change===undefined))
    throw Error('see 需要 --sheet 新文件.png，单独诊断可以只加 --audit');
  if(matte&&!outputs.sheet)throw Error('--matte 需配合 --sheet 校样文件');
  if(stage&&!outputs.sheet&&audit?.change===undefined)throw Error('--stage 需配合 --sheet 校样文件或 audit.change');
  return {apply,outputs,brief,compare,matte,stage};
}

function briefReceipt(result,report,automatic){
  const {ok,mode,revision,commands,changed,reimport,timeline,verified,head,pin,sculpt,forms,transfer,rig,contact,keys,weights,dynamics,performance,mesh,cues,cueCount,proof}=result;
  const check=rig?.check;
  const moved=transfer&&!transfer.first?{skins:transfer.skins,forms:transfer.forms,outlines:transfer.outlines,clips:transfer.clips,
    layer:transfer.layer,seams:transfer.seams,keptSeams:transfer.keptSeams,aligned:transfer.aligned,
    samples:transfer.check?.samples,skipped:transfer.skipped,
    omitted:transfer.omitted,storedOnly:transfer.storedOnly,firstBinding:transfer.bindings?.[0]}:transfer;
  return {ok,mode,revision,changed,commands,reimport,separate:result.separate,timeline,verified,head,pin,sculpt,forms,keys,weights,transfer:moved,
    rig:check?.ok&&!check.prevented?{id:rig.id,samples:check.samples,maxError:check.maxError}:rig,
    contact:contact&&{id:contact.id,move:contact.move,affected:contact.affected,
      before:contact.before.peak,time:contact.before.time,after:contact.after?.peak,...contact.drawing&&{drawing:contact.drawing,keys:contact.keys}},
    dynamics,performance,mesh,cueCount,ids:cues?.map(c=>c.id),
    times:automatic&&proof?.changedPixels?proof.times:undefined,
    pixels:proof?.changedPixels,stage:proof?.stage,matte:proof?.matte,alpha:proof?.alpha,audit:proof?.audit,report};
}

function writeOutputs(outputs,content,apply){
  const created=[];
  try{
    for(const [key,target] of Object.entries(outputs)){
      createFile(target,content[key]());
      created.push(target);
    }
    apply?.();
  }catch(error){
    for(const target of created)fs.rmSync(target,{force:true});
    throw error;
  }
}

function proofOptions(request,outputs,audit,matte,stage){
  return {audit,matte,stage,automatic:request.times===undefined,report:!!outputs.report,render:!!outputs.sheet,
    crop:request.region!==undefined||request.focus!==undefined};
}

export async function seeFile(file,model,request,options,audit){
  fields(request,['times','region','focus','padding'],'see');
  const {outputs,compare,brief,matte,stage}=destinations(file,options,true,audit);
  const region=reviewRegion(model,request);
  const times=request.times===undefined?[null]:reviewFrames(model,request,[]);
  let prior;
  if(compare){
    const {readSource}=await import('./face-plan.mjs');
    prior=documentSession(readSource(compare)).model;
    if(times.some(t=>t!==null&&t>prior.animation.duration))throw Error('times 超出旧版主轴。请给出两版共同的时刻');
  }
  const {bytes,result:proof,audit:details}=makeSheet(prior??model,prior&&model,times,region,
    proofOptions(request,outputs,audit,matte,stage));
  if(prior&&proof.times?.some(t=>t!==null&&t>prior.animation.duration))
    throw Error('异常时刻超过旧工程时长。用 times 指定两版共同的取景时刻');
  const result={ok:true,mode:'see',revision:model.revision,before:prior?.revision,region,
    ...proof,files:outputs};
  writeOutputs(outputs,{sheet:()=>bytes,report:()=>JSON.stringify({...result,file,compare,details},null,2)});
  return brief?{ok:true,region,times:proof.times,pixels:proof.changedPixels,stage:proof.stage,matte:proof.matte,alpha:proof.alpha,audit:proof.audit,sheet:outputs.sheet,report:outputs.report}:result;
}

function rejectedEdit(sheet,outputs,command,sources){
  const files={};
  if(outputs.report)files.report=outputs.report;
  if(outputs.sheet)files.sheet=outputs.sheet;
  const result={ok:false,mode:'blocked',at:'audit',error:'运动诊断未通过。工程未写入',files,...sheet.result};
  writeOutputs(files,{sheet:()=>sheet.bytes,report:()=>JSON.stringify({result,command,sources,details:sheet.audit},null,2)});
  return result;
}

export function editFile(file,session,request,options,audit){
  const {apply,outputs,brief,matte,stage}=destinations(file,options,false,audit);
  let edit;
  try{edit=prepareEdit(session,request,sampleDrawing);}
  catch(error){
    if(!error.reimport)throw error;
    const {at,hint,reimport,details}=error;
    const result={ok:false,mode:'blocked',at,error:error.message,hint,reimport,report:outputs.report};
    if(outputs.report)createFile(outputs.report,JSON.stringify({result,details},null,2));
    return result;
  }
  const {draft,command,sources,cues,times,region,result}=edit;
  const data=JSON.stringify(draft.model);
  documentSession(JSON.parse(data));
  const sheet=(outputs.sheet||audit!==undefined)&&makeSheet(session.model,draft.model,times,region,
    proofOptions(request,outputs,audit,matte,stage));
  if(sheet?.result?.audit?.passed===false)return rejectedEdit(sheet,outputs,command,sources);
  if(sheet)result.proof=sheet.result;
  if(Object.keys(outputs).length)result.files=outputs;
  if(apply||outputs.out){
    result.mode=apply?'applied':'saved';
    if(result.changed)result.undo='undo '+(outputs.out??file);
  }
  const content={out:()=>data,commands:()=>JSON.stringify(command),sheet:()=>sheet.bytes,
    player:()=>pack(draft.model,'player'),html:()=>pack(draft.model,'editor'),report:()=>JSON.stringify({result,cues,sources,command,details:sheet?.audit},null,2)};
  try{writeOutputs(outputs,content,apply?()=>mutateFile(file,command):undefined);}
  catch(error){
    if(sources[error.commandIndex])error.at=sources[error.commandIndex];
    throw error;
  }
  return brief?briefReceipt(result,outputs.report,request.times===undefined):result;
}
