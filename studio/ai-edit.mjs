import {fields,poseValues,cueCommands} from './ai-cues.mjs';
import {planAdjust} from './ai-adjust.mjs';
import {planForms} from './ai-forms.mjs';
import {planPerformance} from './performance-plan.mjs';
import {planDynamics} from './ai-dynamics.mjs';
import {faceRecipe} from './face-recipe.mjs';
import {planWeights} from './ai-weights.mjs';
import {documentSession} from './model.mjs';
import {planMarks} from './ai-marks.mjs';
import {timelineRows} from './timeline-rows.mjs';
import {keyPatterns,openingPose} from './ai-key-patterns.mjs';
import {planKeys,resolveBoneTracks,snapKeys} from './ai-keys.mjs';
import {planContact} from './ai-contact.mjs';
import {planReimport} from './ai-reimport.mjs';
import {planTransfer} from './ai-transfer.mjs';
import {planSculpt} from './ai-sculpt.mjs';
import {planUnmatte} from './ai-unmatte.mjs';
import {planPathPoints,planPointAxes,initialOutline} from './ai-path-points.mjs';
import {planMorph} from './ai-path-morph.mjs';
import {planSeparation} from './ai-separate.mjs';
import {planPins} from './ai-pin.mjs';
import {planRig} from './ai-rig.mjs';
import {planMesh} from './ai-mesh.mjs';
import {sourceFingerprint} from './source-identity.mjs';

function paintCommands(rows,emit,current,base,revision){
  let sketch;
  for(const [i,row] of rows.entries()){
    const where='paint['+i+']';
    if(!row?.points?.key)sketch=undefined;
    fields(row,['id','ids','attrs','style','unmatte','points','morph'],where);
    const ids=row.ids??[row.id];
    if(!Array.isArray(ids)||!ids.length||ids.some(id=>typeof id!=='string'||!id)||row.ids&&row.id)
      throw Error(where+' 需要指定 id 或 ids');
    if(row.morph!==undefined){
      try{
        if(revision===undefined)throw Error('按段配对请带上 find 返回的 revision');
        if(['attrs','style','unmatte','points'].some(k=>row[k]!==undefined))throw Error('morph 须单独一行');
        planMorph(current(),ids,row.morph,emit,where+'.morph');
      }catch(error){error.at??=where+'.morph';throw error;}
      continue;
    }
    if(row.points!==undefined){
      if(row.attrs!==undefined||row.style!==undefined||row.unmatte!==undefined)
        throw Error(where+' 的 points 须与 attrs、style、unmatte 分行');
      // Consecutive outline keys only need the preceding keys. Keep the same
      // isolated document and apply the native commands until the source changes.
      const keep=row.points?.key&&rows[i+1]?.points?.key;
      const active=sketch??current();
      if(keep&&!sketch)sketch=active===base?documentSession(structuredClone(base.model)):active;
      planPathPoints(sketch??active,ids,row.points,(op,at)=>{
        if(keep)sketch.dispatch(op);
        emit(op,at);
      },where,base.index);
      continue;
    }
    if(row.unmatte!==undefined){
      if(row.attrs!==undefined||row.style!==undefined)throw Error(where+' 去纸色须与 attrs、style 分行');
      planUnmatte(current(),ids,row.unmatte,emit,where);
      continue;
    }
    let count=0;
    for(const [op,changes] of [['attr',row.attrs],['style',row.style]]){
      if(changes===undefined)continue;
      if(!changes||Array.isArray(changes)||typeof changes!=='object')throw Error(where+' 的属性须为对象');
      for(const [name,value] of Object.entries(changes)){
        for(const id of ids)emit({op,id,name,value},where+'.'+id+'.'+name);
        count++;
      }
    }
    if(!count)throw Error(where+' 需要 attrs、style、points 或 unmatte');
  }
}

function planHead(session,input,emit){
  try{
    const {command,locations,summary}=faceRecipe(session,input);
    command.commands.forEach((op,i)=>emit(op,'head.'+locations[i]));
    return {commands:command.commands.length,...summary};
  }catch(error){error.at=error.at?'head.'+error.at:'head';throw error;}
}

function sourceRows(op,rows,keys,emit){
  if(rows===undefined)return;
  if(!Array.isArray(rows)||!rows.length)throw Object.assign(Error(op+' 需要非空绘片列表'),{at:op});
  for(const [i,row] of rows.entries()){
    const at=op+'['+i+']';
    try{emit({op,...fields(row,keys,at)},at);}
    catch(error){error.at=at;throw error;}
  }
}

function groupCommands(groups,emit){
  if(!groups||typeof groups!=='object'||Array.isArray(groups)||!Object.keys(groups).length)
    throw Object.assign(Error('groups 需要以新组 ID 为键的非空对象'),{at:'groups'});
  for(const [id,members] of Object.entries(groups)){
    const at='groups.'+id;
    if(!Array.isArray(members)||members.some(member=>typeof member!=='string'||!member.trim()))
      throw Object.assign(Error(at+' 需要连续同级绘片的 ID 列表'),{at});
    emit({op:'group',id,members:[...members]},at);
  }
}

function editTimeline(animation,spec,keys,emit){
  fields(spec,['duration','loop','reset','fromKeys'],'timeline');
  if(spec.fromKeys!==undefined){
    const source=keys?.from?.animation??keys?.from;
    if(spec.fromKeys!==true||spec.reset!==true||spec.duration!==undefined||spec.loop!==undefined||
        keys?.clip!==undefined||keys?.channels!==undefined||!Number.isFinite(source?.duration)||typeof source?.loop!=='boolean')
      throw Object.assign(Error('按文件整段替换用 timeline:{reset:true,fromKeys:true} 和带 duration、loop 的 keys.from，不另选通道或片段'),{at:'timeline.fromKeys'});
    spec={reset:true,duration:source.duration,loop:source.loop};
  }
  emit({op:'motion-settings',...spec},'timeline');
  const rows=spec.reset===true?timelineRows(animation):[];
  return {duration:spec.duration??animation.duration,loop:spec.loop??animation.loop??true,
    ...spec.reset===true&&{cleared:{rows:rows.length,keys:rows.reduce((n,r)=>n+r.keys.length,0),layers:animation.layers?.length??0}}};
}

// Expand high-level intent into the same atomic commands as the editor.
export function planEdits(session,request,sampleDrawing){
  fields(request,['revision','reimport','identify','separate','create','groups','timeline','marks','map','face','head','pin','values','transfer','adjust','sculpt','forms','cues','keys','paint','mesh','rig',
    'weights','dynamics','performance','contact','ops','times','region','focus','padding','expect'],'request');
  const {model}=session,base=model.revision;
  if(request.revision!==undefined&&request.revision!==base)throw Error('工程版本冲突。当前 '+base);
  for(const name of ['cues','paint','ops'])if(request[name]!==undefined&&!Array.isArray(request[name]))throw Error(name+' 需要列表');
  const commands=[],sources=[];
  const emit=(command,where)=>{commands.push(command);sources.push(where);};
  let checkRig,checkTransfer,checkContact;
  function pendingModel(){
    if(!commands.length)return model;
    try{return session.preview({op:'batch',commands}).model;}
    catch(error){error.at=sources[error.commandIndex]??error.at;throw error;}
  }
  const current=()=>commands.length?documentSession(pendingModel()):session;
  const reimport=request.reimport===undefined?undefined:planReimport(model,request.reimport,emit);
  sourceRows('identify',request.identify,['parent','at','tag','id'],emit);
  const separate=request.separate===undefined?undefined:planSeparation(session,request.separate,current,emit,request.revision);
  sourceRows('create',request.create,['parent','before','tag','id','attrs','text'],emit);
  if(request.groups!==undefined)groupCommands(request.groups,emit);
  const timeline=request.timeline===undefined?undefined:editTimeline(model.animation,request.timeline,request.keys,emit);
  if(request.marks!==undefined)planMarks(request.marks,emit);
  const transfer=request.transfer===undefined?undefined:planTransfer(pendingModel(),request.transfer,emit,fn=>{checkTransfer=fn;});
  const head=request.head===undefined?undefined:planHead(current(),request.head,emit);
  const rig=request.rig===undefined?undefined:planRig(current(),request.rig,emit,fn=>{checkRig=fn;});
  if(request.adjust!==undefined)planAdjust(pendingModel(),request.adjust,emit);
  const pins=request.pin===undefined?undefined:planPins(pendingModel(),request.pin,emit);
  const sculpt=request.sculpt===undefined?undefined:planSculpt(pendingModel(),request.sculpt,emit);
  planPointAxes(request,pendingModel,emit);
  const forms=request.forms===undefined?undefined:planForms(pendingModel(),request.forms,emit);
  const pattern=request.keys===undefined?undefined:keyPatterns(request.keys);
  const beforeSnap=pattern?.snap===undefined||pattern.snap==='frame'?undefined:pendingModel();
  const aligned=beforeSnap?snapKeys(beforeSnap,resolveBoneTracks(beforeSnap,pattern)):pattern;
  const manual=poseValues((request.face||request.values||request.map)?pendingModel():model,request,request.map);
  const pose=aligned?.firstPose?openingPose(aligned.params,manual):manual;
  if(Object.keys(pose).length)emit({op:'pose',values:pose},'pose');
  paintCommands(request.paint??[],emit,current,session,request.revision);
  const mesh=request.mesh===undefined?undefined:planMesh(current(),request.mesh,emit);
  const performance=request.performance===undefined?undefined:planPerformance(pendingModel(),request.performance,emit);
  const actions=request.cues??[],all=pins?.cue?[...actions,pins.cue]:actions;
  const posed=all.length?pendingModel():model;
  const cues=cueCommands(posed,all,request.map,emit);
  for(const [i,op] of (request.ops??[]).entries()){
    if(!op?.op||['batch','undo','redo'].includes(op.op))throw Error('ops['+i+'] 需要单条文档编辑');
    const where='ops['+i+']';
    emit(op.op==='outline.set'?initialOutline(op,request.revision,session,current,where):op,where);
  }
  const target=aligned&&pendingModel();
  let keySpec=aligned&&!aligned.snapped?resolveBoneTracks(target,aligned):aligned;
  if(keySpec?.snap==='frame')keySpec=snapKeys(target,keySpec);
  else if(keySpec?.snapped&&request.ops?.length)snapKeys(target,{...keySpec,snap:0});
  const keys=keySpec&&planKeys(target,keySpec,emit);
  const weights=request.weights===undefined?undefined:planWeights(pendingModel(),request.weights,emit);
  const dynamics=request.dynamics===undefined?undefined:planDynamics(pendingModel(),request.dynamics,emit);
  const contact=request.contact===undefined?undefined:planContact(pendingModel(),request.contact,emit,fn=>{checkContact=fn;},sampleDrawing);
  if(!commands.length&&mesh?.extended===false)throw Error('网格已包含当前图形，无需扩边');
  if(!commands.length)throw Error('没有编辑内容。用 ai help edit 查看最小输入');
  const command={op:'batch',expectRevision:base,expectSourceFingerprint:sourceFingerprint(model),commands};
  const preview={base,commands:commands.length,reimport,separate,timeline,transfer,sculpt,forms,head,pin:pins?.summary,rig,contact,keys,weights,dynamics,performance,
    pose:Object.keys(pose).length?pose:undefined,mesh,
    ...cues.length&&{cueCount:cues.length,cues:cues.slice(0,6)}};
  return {command,preview,sources,cues,keySpec,checkRig,checkTransfer,checkContact};
}
