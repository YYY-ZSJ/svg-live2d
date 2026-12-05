import {replayIdentity,replayTake} from './replay-take.mjs';
import {auditMotion} from './motion-audit.mjs';

export function mountReplayPanel({host,model,saveAs,notify}){
  host.innerHTML='<details><summary>命令重放与画面对照</summary><button data-replay="pin">从当前工程生成回放脚本</button>'+
    '<label>打开脚本<input type="file" accept=".json" data-replay="file"></label><label>回放脚本 JSON<textarea data-replay="script" rows="7"></textarea></label>'+
    '<button data-replay="run">运行并下载观察记录</button><button data-replay="audit">检查运动接缝和约束</button><output data-replay="progress"></output></details>';
  const field=id=>host.querySelector('[data-replay="'+id+'"]');
  field('pin').onclick=()=>{
    const m=model();field('script').value=JSON.stringify({schema:1,base:replayIdentity(m),commands:[],timeline:{start:0,end:m.animation.duration,fps:8,includeEnd:true},
      views:[{id:'角色',view:m.view,width:320}],audit:{tolerance:.25,contacts:[]}},null,2);
  };
  field('file').onchange=async()=>{
    try{const f=field('file').files[0];if(f)field('script').value=JSON.stringify(JSON.parse(await f.text()),null,2);}
    catch(e){notify(e.message);}
    field('file').value='';
  };
  field('run').onclick=async()=>{
    const b=field('run'),status=field('progress');b.disabled=true;status.textContent='';
    try{
      const m=model(),r=await replayTake(m,JSON.parse(field('script').value),(i,n)=>status.textContent=i+' / '+n);
      saveAs(m.title+'.replay.zip',r.archive,r.archive.type);status.textContent='已导出 '+r.report.views.length+' 个视窗';
    }catch(e){status.textContent=e.message;notify(e.message);}finally{b.disabled=false;}
  };
  field('audit').onclick=async()=>{
    const b=field('audit'),status=field('progress');b.disabled=true;
    try{
      const m=model(),r=await auditMotion(m,JSON.parse(field('script').value),(i,n)=>status.textContent=i+' / '+n);
      saveAs(m.title+'.audit.json',JSON.stringify(r,null,2),'application/json');
      status.textContent=r.passed?'已通过 '+r.frames.length+' 个采样姿态':r.summary.map(p=>p.id+' · '+p.code+' @ '+p.peakTime+' s').join('\n');
    }catch(e){status.textContent=e.message;notify(e.message);}finally{b.disabled=false;}
  };
  return ()=>{};
}
