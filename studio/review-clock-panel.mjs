import {mountReferenceView} from './review-reference.mjs';

export function mountReviewClock({host,assessment,model,saveAs,notify}){
  const refreshReference=mountReferenceView(host,assessment,model,saveAs,notify);
  const box=document.createElement('details');
  box.innerHTML='<summary>修正工时与验收日志</summary><button data-load-trial>载入预登记作业</button><input data-trial-file type="file" accept=".json" hidden><p data-task hidden></p><label>预登记案例<input data-case></label><label>原稿 SHA-256<input data-source></label><label>操作者代号<input data-operator></label><label>操作方式<select data-type><option value="">选择</option><option value="human">真人操作</option><option value="automation">自动化操作</option></select></label><label>实验条件<select data-mode><option value="baseline">基线</option><option value="automatic">全自动</option><option value="assisted">局部确认</option><option value="manual">完整人工</option></select></label><button data-begin>开始计时</button><button data-pause>暂停计时</button><button data-resume>继续计时</button><label>验收依据或中止原因<input data-note></label><button data-accepted>记录达标</button><button data-incomplete>记录未达标</button><button data-save>下载测评日志</button><output></output>';
  host.append(box);const f=n=>box.querySelector('[data-'+n+']');
  let loaded;
  f('load-trial').onclick=()=>f('trial-file').click();
  f('trial-file').onchange=async()=>{
    try{
      const file=f('trial-file').files[0];if(!file)return;
      const row=JSON.parse(await file.text());
      if(row.schema!=='svg-live2d.review-trial/1'||!row.trialId||!row.registeredEntry||!row.task)throw Error('请选择预登记作业 JSON');
      f('case').value=row.caseId;f('source').value=row.registeredSource;f('operator').value=row.operator;f('mode').value=row.condition;
      f('task').textContent=row.task+' · '+row.entry;f('task').hidden=false;loaded=row;
    }catch(e){notify(e.message);}finally{f('trial-file').value='';}
  };
  function status(){
    const r=assessment.read(),active=r&&['running','paused'].includes(r.status);
    f('load-trial').disabled=Boolean(active);f('begin').disabled=Boolean(active);f('pause').disabled=r?.status!=='running';f('resume').disabled=r?.status!=='paused';
    for(const k of ['accepted','incomplete'])f(k).disabled=!active;
    f('save').disabled=!r;
    box.querySelector('output').textContent=r?r.status+' · '+(r.elapsedMs/1000).toFixed(1)+' 秒 · '+r.localDecisions+' 次归属或连接决定':'';
  }
  function bind(k,fn){f(k).onclick=()=>{try{fn();status();}catch(e){notify(e.message);}};}
  box.ontoggle=()=>{if(box.open&&!f('source').value)f('source').value=model().source.sha256;status();};
  bind('begin',()=>assessment.begin({...loaded,caseId:f('case').value,operator:f('operator').value,operatorType:f('type').value,condition:f('mode').value,registeredSource:f('source').value}));
  for(const k of ['pause','resume','accepted','incomplete'])bind(k,()=>assessment.change(k,f('note').value));
  bind('save',()=>saveAs('review-log.json',JSON.stringify(assessment.read(),null,2),'application/json'));
  status();return ()=>{status();refreshReference();};
}
