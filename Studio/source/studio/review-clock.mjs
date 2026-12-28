import {sourceFingerprint} from './source-identity.mjs';
import {digestText} from './resource-digest.mjs';
const modes=['baseline','automatic','assisted','manual'];
const actions=new Set(['structure.part','structure.confirm','structure.reject','structure.connection','structure.nativeReview','structure.addContinuation','structure.bindContact']);

export function reviewModelIdentity(m){
  return digestText(JSON.stringify([sourceFingerprint(m),m.rig,m.pose,m.animation,m.structure??null]));
}

function commandDetails(command,model){
  if(command.op==='batch')return command.commands.flatMap(c=>commandDetails(c,model));
  const row={op:command.op};
  if(command.id!=null)row.id=command.id;
  if(actions.has(command.op)){
    const id=command.op==='structure.part'?'review/'+command.id:command.id;
    const s=model?.structure,parts=s?.parts??[],link=id!=null?s?.connections?.find(c=>c.id===id):s?.connections?.[command.index];
    const ownerTargets=key=>parts.find(p=>p.id===key)?.targets??[];
    let targets=command.targets??command.value?.targets;
    if(!targets&&command.ends)targets=command.ends.flatMap(([key])=>ownerTargets(s?.hairTracks?.visible?.find(f=>String(f.id)===String(key))?.surfaceCandidate));
    if(!targets&&command.op==='structure.nativeReview'){
      const order=s?.nativeOrders?.candidates?.find(r=>r.id===id);if(order)targets=[order.front,order.behind];
    }
    targets??=command.target?[command.target]:link?[...ownerTargets(link.part),...ownerTargets(link.owner)]:ownerTargets(id);
    row.targets=[...new Set(targets)];
    if(command.ends)row.ends=structuredClone(command.ends);
  }
  return [row];
}

export function reviewClock(now=()=>performance.now(),wall=()=>new Date().toISOString()){
  let record=null,start=0,active=false,total=0;
  function running(){return active?total+(now()-start):total;}
  function mark(event,data={}){
    if(record)record.events.push({at:wall(),activeMs:running(),event,...data});
  }
  function read(){
    if(!record)return null;
    const elapsedMs=running(),confirmations=record.events.flatMap(e=>e.operations??[]).filter(op=>actions.has(op.op));
    return structuredClone({...record,elapsedMs,localDecisions:confirmations.length,
      selfReportedHumanMs:record.operatorType==='human'&&record.status==='accepted'?elapsedMs:null});
  }
  function begin({caseId,operator,operatorType,condition,registeredSource,registeredEntry,trialId}){
    if(record&&['running','paused'].includes(record.status))throw Error('已有测评正在记录');
    if(!caseId?.trim()||!operator?.trim()||!['human','automation'].includes(operatorType)||!modes.includes(condition))throw Error('请填写案例、操作者、操作方式和实验条件');
    if(!/^[0-9a-f]{64}$/i.test(registeredSource??''))throw Error('请指定预登记原稿的 SHA-256');
    if(registeredEntry!=null&&!/^[0-9a-f]{64}$/i.test(registeredEntry))throw Error('起始工程摘要应为 SHA-256');
    record={version:2,...(registeredEntry?{registeredEntry:registeredEntry.toLowerCase()}:{}),...(trialId?{trialId:String(trialId)}:{}),caseId,operator,operatorType,condition,registeredSource:registeredSource.toLowerCase(),status:'running',events:[]};
    total=0;start=now();active=true;mark('start');return read();
  }
  function change(action,note='',model){
    if(!record||!['running','paused'].includes(record.status))throw Error('没有活动中的测评');
    if(action==='pause'&&active){total=running();active=false;record.status='paused';}
    else if(action==='resume'&&!active){start=now();active=true;record.status='running';}
    else if(['accepted','incomplete'].includes(action)){
      if(!note.trim())throw Error('结束前请记录成品验收依据或中断原因');
      if(action==='accepted'){
        const docs=record.events.filter(e=>e.event==='document'),entry=docs.find(e=>e.via==='open');
        if(entry?.source!==record.registeredSource||docs.at(-1)?.source!==record.registeredSource||
          (record.registeredEntry&&entry.identity!==record.registeredEntry))throw Error('从开始计时后重新打开登记原稿及其起始工程，才能记录完整工时');
      }
      if(model?.source?.svg)record.finalModelIdentity=reviewModelIdentity(model);
      total=running();active=false;record.status=action;
    }else throw Error('重复或无效的测评状态变更');
    mark(action,{note});return read();
  }
  function opened(model,via='open'){
    if(record&&['running','paused'].includes(record.status))mark('document',{via,source:model.source.sha256,title:model.title,revision:model.revision,identity:model.source.svg?reviewModelIdentity(model):null});
  }
  function operation(cmd,revision,ok=true,message='',model){
    if(record&&['running','paused'].includes(record.status))mark(ok?'edit':'failed',{revision,paused:!active,
      ...(ok&&record.registeredEntry&&model?.source?.svg?{identity:reviewModelIdentity(model)}:{}),
      ...(ok?{operations:commandDetails(cmd,model)}:{attempt:commandDetails(cmd,model),message})});
  }
  return {begin,change,opened,operation,read};
}
