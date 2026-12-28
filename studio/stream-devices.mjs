export const cameraFiles={
  sdk:'vision_bundle.mjs',js:'vision_wasm_internal.js',
  wasm:'vision_wasm_internal.wasm',model:'face_landmarker.task'
};

function decode(value){
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(value).buffer;
  const raw=atob(value),out=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
  return out.buffer;
}
async function visionBuffers(files){
  const data={};
  for(const [id,name] of Object.entries(cameraFiles)){
    const source=files[id];
    if(!source)throw Error('请提供本机识别资源 '+name);
    data[id]=typeof source==='string'?decode(source):await source.arrayBuffer();
  }
  return data;
}

function stopTracks(stream){
  for(const track of stream?.getTracks()??[])track.stop();
}

function device(kind,onStatus,onClose){
  let closed=false,stream;
  function stop(reason='off',message=''){
    if(closed)return;
    closed=true;stopTracks(stream);onClose();onStatus(reason,message);
  }
  const fail=error=>stop('error',error.message??String(error));
  async function open(constraints){
    if(closed)return null;
    if(!navigator.mediaDevices?.getUserMedia)throw Error('请用本机 Chrome 或 Edge 的安全上下文开启设备');
    onStatus('permission');
    const result=await navigator.mediaDevices.getUserMedia({[kind]:constraints});
    if(closed){stopTracks(result);return null;}
    stream=result;
    for(const track of result.getTracks())track.onended=()=>stop('disconnected');
    return stream;
  }
  return {open,stop,fail,get closed(){return closed;}};
}

export function cameraInput(files,workerSource,onSample,onStatus){
  const video=document.createElement('video');
  video.muted=true;video.playsInline=true;
  let worker,busy=false,callback,last=-Infinity,watchdog;
  const source=device('video',onStatus,()=>{
    clearTimeout(watchdog);
    if(callback!==undefined)video.cancelVideoFrameCallback(callback);
    video.pause();video.srcObject=null;worker?.terminate();worker=null;
  });
  async function next(time){
    if(source.closed)return;
    callback=video.requestVideoFrameCallback(next);
    if(busy||time-last<1000/30-1)return;
    busy=true;last=time;
    let frame;
    try{
      frame=await createImageBitmap(video);
      if(source.closed)return;
      worker.postMessage({frame,time},[frame]);
      watchdog=setTimeout(()=>source.fail(new Error('识别线程未响应，请重新开启摄像头')),5000);
      frame=null;
    }catch(error){source.fail(error);}
    finally{frame?.close();}
  }
  async function start(){
    if(!video.requestVideoFrameCallback)throw Error('当前浏览器不支持逐帧摄像头采样');
    const assets=await visionBuffers(files);
    if(source.closed)return;
    const url=URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}));
    try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
    worker.onerror=e=>source.fail(new Error(e.message||'识别线程启动失败'));
    watchdog=setTimeout(()=>source.fail(new Error('面捕模型加载超时')),30000);
    worker.onmessage=async({data})=>{
      if(source.closed)return;
      if(data.error){source.fail(new Error(data.error));return;}
      clearTimeout(watchdog);
      if(!data.ready){
        busy=false;
        try{onSample(data.face);}catch(error){source.fail(error);}
        return;
      }
      try{
        const stream=await source.open({width:{ideal:640},height:{ideal:480},frameRate:{ideal:30}});
        if(!stream)return;
        video.srcObject=stream;await video.play();if(source.closed)return;
        onStatus('on');callback=video.requestVideoFrameCallback(next);
      }catch(error){source.fail(error);}
    };
    worker.postMessage({assets},Object.values(assets));
  }
  onStatus('loading');start().catch(source.fail);
  return source;
}

export function microphoneInput(onLevel,onStatus){
  let context,reader,callback;
  const source=device('audio',onStatus,()=>{
    cancelAnimationFrame(callback);reader?.disconnect();
    if(context&&context.state!=='closed')context.close().catch(()=>{});
  });
  async function start(){
    context=new AudioContext();
    await context.resume();
    const stream=await source.open({echoCancellation:true,noiseSuppression:true,autoGainControl:false});
    if(!stream)return;
    const input=context.createMediaStreamSource(stream);
    reader=context.createAnalyser();reader.fftSize=1024;input.connect(reader);
    const data=new Float32Array(reader.fftSize);
    function read(){
      reader.getFloatTimeDomainData(data);
      let sum=0,squares=0;
      for(const x of data){sum+=x;squares+=x*x;}
      const rms=Math.sqrt(Math.max(0,squares/data.length-(sum/data.length)**2));
      onLevel(Math.min(1,Math.max(0,(rms-.009)/.13)));
    }
    function tick(){
      if(source.closed)return;
      try{read();callback=requestAnimationFrame(tick);}catch(error){source.fail(error);}
    }
    onStatus('on');tick();
  }
  onStatus('loading');start().catch(source.fail);
  return source;
}
