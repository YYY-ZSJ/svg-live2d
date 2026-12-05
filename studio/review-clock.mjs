const modes=['baseline','automatic','assisted','manual'];
const actions=new Set(['structure.part','structure.confirm','structure.reject','structure.connection']);

function commandDetails(command){
  if(command.op==='batch')return command.commands.flatMap(commandDetails);
  const row={op:command.op};
  if(command.id!=null)row.id=command.id;
  if(actions.has(command.op))row.targets=[...(command.targets??command.value?.targets??[])];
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
  function begin({caseId,operator,operatorType,condition,registeredSource}){
    if(record&&['running','paused'].includes(record.status))throw Error('已有测评正在记录');
    if(!caseId?.trim()||!operator?.trim()||!['human','automation'].includes(operatorType)||!modes.includes(condition))throw Error('请填写案例、操作者、操作方式和实验条件');
    if(!/^[0-9a-f]{64}$/i.test(registeredSource??''))throw Error('请指定预登记原稿的 SHA-256');
    record={version:1,caseId,operator,operatorType,condition,registeredSource:registeredSource.toLowerCase(),status:'running',events:[]};
    total=0;start=now();active=true;mark('start');return read();
  }
  function change(action,note=''){
    if(!record||!['running','paused'].includes(record.status))throw Error('没有活动中的测评');
    if(action==='pause'&&active){total=running();active=false;record.status='paused';}
    else if(action==='resume'&&!active){start=now();active=true;record.status='running';}
    else if(['accepted','incomplete'].includes(action)){
      if(!note.trim())throw Error('结束前请记录成品验收依据或中断原因');
      if(action==='accepted'&&!record.events.some(e=>e.event==='document'&&e.via==='open'&&e.source===record.registeredSource))throw Error('从开始计时后重新打开登记原稿，才能记录完整工时');
      total=running();active=false;record.status=action;
    }else throw Error('重复或无效的测评状态变更');
    mark(action,{note});return read();
  }
  function opened(model,via='open'){
    if(record&&['running','paused'].includes(record.status))mark('document',{via,source:model.source.sha256,title:model.title,revision:model.revision});
  }
  function operation(cmd,revision,ok=true,message=''){
    if(active)mark(ok?'edit':'failed',{revision,...(ok?{operations:commandDetails(cmd)}:{attempt:commandDetails(cmd),message})});
  }
  return {begin,change,opened,operation,read};
}
