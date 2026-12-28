import {localEndpoint} from './stream-link.mjs';
import {editorBindings} from './cubism-bindings.mjs';

const responseMs=6000,approvalMs=60000,checkInterval=700;
export const defaultPort=22033;

// Read one consistent model. No calls that write values, save documents or alter Editor settings.
export async function readEditor({port=defaultPort,signal,onStatus=()=>{}}={}){
  signal?.throwIfAborted();
  const socket=new WebSocket(localEndpoint(port));
  let sequence=0,pending;
  function wait(label,delay=responseMs){
    signal?.throwIfAborted();
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>fail(label+'超时'),delay);
      pending={resolve,reject,timer};
    });
  }
  function finish(error,value){
    if(!pending)return;
    const next=pending;pending=null;clearTimeout(next.timer);
    if(error)next.reject(error);else next.resolve(value);
  }
  const fail=msg=>finish(Error(msg)),abort=()=>fail('已取消读取');
  signal?.addEventListener('abort',abort);
  socket.onopen=()=>finish();
  socket.onerror=()=>fail('无法连接本机 Cubism Editor，请检查端口和外部应用设置');
  socket.onclose=()=>fail('本机编辑器连接已关闭');
  socket.onmessage=({data})=>{
    if(typeof data!=='string')return;
    let message;
    try{message=JSON.parse(data);}catch{return fail('编辑器响应不是 JSON');}
    if(!pending?.method||message?.Type==='Event')return;
    if(message?.RequestId!=null&&message.RequestId!==String(sequence))return;
    if(message.Type==='Error')return fail(pending.method+' · '+(message.ErrorType??'请求被拒绝'));
    if(message.Type!=='Response'||message.Method!==pending.method||!message.Data)return fail('编辑器响应与请求不一致');
    finish(null,message.Data);
  };
  function request(Method,Data={}){
    if(socket.readyState!==WebSocket.OPEN)throw Error('编辑器连接已关闭');
    const RequestId=String(++sequence);
    socket.send(JSON.stringify({Type:'Request',RequestId,Method,Data}));
    const result=wait(Method);pending.method=Method;
    return result;
  }
  try{
    await wait('连接本机编辑器');
    const registration=await request('RegisterPlugin',{Name:'SVG Live2D Studio'});
    if(!registration.Token)throw Error('编辑器未返回注册结果');
    const deadline=Date.now()+approvalMs;
    while((await request('GetIsApproval')).Result!==true){
      onStatus('请在 Cubism Editor 的外部应用设置允许 SVG Live2D Studio 读取当前模型');
      if(Date.now()>deadline)throw Error('未获得编辑器授权，已停止读取');
      const poll=wait('等待编辑器授权'),timer=setTimeout(()=>finish(),checkInterval);
      try{await poll;}finally{clearTimeout(timer);}
    }
    onStatus('正在读取当前模型的参数、分组和姿态');
    const {ModelUID}=await request('GetCurrentModelUID');
    if(!ModelUID)throw Error('请先在编辑器中打开可读取的模型');
    const {Parameters}=await request('GetParameters',{ModelUID});
    const {Groups}=await request('GetParameterGroups',{ModelUID});
    const values=await request('GetParameterValues',{ModelUID});
    if((await request('GetCurrentModelUID')).ModelUID!==ModelUID)throw Error('读取期间已切换模型，请重新检查');
    return editorBindings(Parameters,Groups,values.Parameters);
  }finally{
    signal?.removeEventListener('abort',abort);
    socket.onmessage=socket.onopen=socket.onerror=socket.onclose=null;
    socket.close();
  }
}
