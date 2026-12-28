import {readEditor,defaultPort} from './cubism-editor.mjs';

export function bridgePanel({host,onResult,onClear,notify,saveAs}){
  const box=document.createElement('fieldset');
  box.innerHTML=`<legend>本机已打开的模型</legend>
    <p>可选。先在 Cubism Editor 打开有权使用的模型并启用外部应用接口。只读参数、分组和姿态。也可直接选择上方的参数快照 JSON。</p>
    <label>本机 Editor 端口<input type="number" min="1024" max="65535"></label>
    <div class="commands"><button type="button">连接并读取参数</button><button type="button" disabled>保存原始参数快照</button></div>
    <output role="status"></output>`;
  host.append(box);
  const port=box.querySelector('input'),[connect,save]=box.querySelectorAll('button'),status=box.querySelector('output');
  port.value=defaultPort;
  let controller,data;
  const clear=()=>{
    controller?.abort();data=null;save.disabled=true;status.textContent='';onClear();
  };
  port.oninput=clear;
  save.onclick=()=>saveAs('model.bindings.json',JSON.stringify(data,null,2),'application/json');
  connect.onclick=async()=>{
    if(controller){controller.abort();return;}
    clear();controller=new AbortController();
    connect.textContent='取消连接';port.disabled=true;status.textContent='正在连接本机编辑器…';
    try{
      data=await readEditor({port:port.value,signal:controller.signal,onStatus:s=>status.textContent=s});
      save.disabled=false;status.textContent='已断开连接 · '+data.display.Parameters.length+' 个参数';
      onResult(data);
    }catch(error){
      status.textContent=error.message;
      if(!controller.signal.aborted)notify(error.message);
    }finally{
      controller=null;connect.textContent='连接并读取参数';port.disabled=false;
    }
  };
  return {reset(visible){clear();box.hidden=!visible;},get data(){return data;}};
}
