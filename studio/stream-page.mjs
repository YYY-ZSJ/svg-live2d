import {loadModel,createInstance} from './web-runtime.mjs';
import {cameraFiles} from './stream-devices.mjs';
import {localEndpoint} from './stream-link.mjs';
import {createBatch} from './batch-stage.mjs';
import {streamDriver} from './stream-driver.mjs';
import {takeTracking} from './take-tracking.mjs';
import {mappingPanel,transparentWindow,saveFrames} from './stream-view.mjs';

const el=id=>document.getElementById(id);
const json=id=>JSON.parse(el(id).textContent);
const labels={off:'已关闭',loading:'加载模型',permission:'等待授权',on:'已就绪',error:'开启失败',
  disconnected:'连接中断',connecting:'正在连接',retry:'断线重连中'};
function toggle(id,on,text){
  el(id).textContent=text;
  el(id).setAttribute('aria-pressed',String(on));
}
let toast;
function notify(text){
  clearTimeout(toast);el('note').hidden=false;el('note').textContent=text;
  toast=setTimeout(()=>el('note').hidden=true,5200);
}
function action(id,fn){
  el(id).onclick=()=>{try{fn();}catch(error){notify(error.message);}};
}
function status(id,value,detail){
  const target={camera:'videoState',mic:'audioState',link:'netState'}[id];
  el(target).textContent=labels[value];
  const on=!['off','error','disconnected'].includes(value);
  if(id==='link'){
    toggle('connect',on,on?'断开':'连接');el('port').disabled=on;
  }else{
    toggle(id,on,(on?'关闭':'开启')+(id==='camera'?'摄像头':'麦克风'));
  }
  if(detail)notify(detail);
}
function devices(driver){
  let data;
  const available=()=>el('assetsLabel').textContent='识别资源就绪 · 本机运行';
  if(el('vision').textContent!=='null'){
    available();el('attribution').hidden=false;
    el('attribution').ontoggle=()=>{
      if(el('attribution').open)el('license').textContent=(data??=json('vision')).license;
    };
  }
  el('files').onchange=()=>{
    const selected=Array.from(el('files').files),files={};
    for(const [key,name] of Object.entries(cameraFiles)){
      const matches=selected.filter(f=>f.name===name);
      if(matches.length!==1){notify('需要恰好一个 '+name);return;}
      files[key]=matches[0];
    }
    data=files;available();el('attribution').hidden=true;
  };
  action('camera',()=>{
    if(driver.source==='camera')return driver.disconnect();
    data??=json('vision');
    if(!data){el('resources').open=true;notify('请先选择本机识别资源目录');return;}
    driver.video(data,json('worker'));
  });
  action('mic',driver.audio);
  action('demo',()=>driver.source==='demo'?driver.disconnect():driver.demo());
  action('center',()=>{driver.calibrate();notify('请正视前方，睁开双眼，放松嘴唇');});
  action('stop',driver.stop);
  const port=el('port');
  port.oninput=()=>el('suffix').textContent='?output=1&port='+port.value;
  port.oninput();
  action('connect',()=>{
    if(driver.source==='link')return driver.disconnect();
    localEndpoint(port.value);driver.connect(port.value);
  });
}

function controls(actor,output,targets){
  const bg=['','light','key'];
  let i=0;
  action('backdrop',()=>el('preview').className=bg[++i%bg.length]);
  action('popup',()=>output.open(actor.elapsed));
  el('gain').oninput=()=>el('gainValue').textContent=el('gain').value+'×';
  el('smooth').oninput=()=>el('delay').textContent=el('smooth').value+' ms';
  el('gain').oninput();el('smooth').oninput();
  const scope=el('recordScope'),rate=el('recordRate'),state=el('takeStatus');
  const tracking=el('recordTracking');
  let recording=false,notes;
  function hint(){
    el('takeInfo').textContent=scope.value==='follow'?
      '记录开始时映射的参数，包括联动目标。新增加的通道从下一段录制开始生效。':
      '记录全部参数、约束后骨矩阵和独立惯性。长时间跟随可单独录制映射参数。';
  }
  scope.onchange=hint;hint();
  action('record',()=>{
    const start=!recording,follow=scope.value==='follow';
    const channels=follow?targets():undefined;
    if(start&&follow&&!channels.length)throw Error('请先在通道映射中选择跟随参数');
    const frames=actor.record(start,{channels,bones:!follow,springs:!follow,fps:rate.value?Number(rate.value):undefined});
    recording=scope.disabled=rate.disabled=tracking.disabled=start;
    toggle('record',start,start?'结束并保存动作':'录制动作数据');
    if(start){
      notes=tracking.checked?takeTracking():null;
      state.textContent='录制中';
      if(follow)el('takeInfo').textContent='本段固定录制 '+channels.length+' 个参数，包含联动目标。';
      return;
    }
    hint();state.textContent='';
    notes?.attach(frames);notes=null;
    saveFrames(frames);
    state.textContent=frames.length+' 帧 · '+(frames.at(-1).time-frames[0].time).toFixed(2)+' 秒';
  });
  return {
    observe(source,sample){notes?.observe(actor.recordedFrames,source,sample);},
    report(){if(recording)state.textContent='录制中 · '+actor.recordedFrames+' 帧';}
  };
}

function report(driver,sample,time,fps){
  const demo=driver.source==='demo';
  toggle('demo',demo,demo?'停止试播':'试播信号');
  el('signal').textContent=sample.calibrating?'校准中':sample.hasFace?
    (demo?'试播中':driver.source==='link'?'协议跟随':'面部跟随'):sample.hasSound?'声音驱动':driver.source==='idle'?'待机':'等待信号';
  el('center').disabled=!sample.hasFace||sample.calibrating;
  el('clock').textContent=[time/60,time%60].map(x=>String(Math.floor(x)).padStart(2,'0')).join(':');
  el('fps').textContent=fps+' FPS';
}

async function stage(model,renderer){
  const host=el('stage');
  if(renderer!=='svg'){
    let batch;
    try{
      batch=await createBatch(model,{host});
      return {actor:batch.add(),batch};
    }catch(error){
      batch?.dispose();
      if(renderer==='webgl')throw error;
      el('backend').title=error.message;
    }
  }
  return {actor:createInstance(model,{host})};
}

export async function launch(){
  const model=loadModel(json('model')),parameters=model.rig.parameters;
  const query=new URLSearchParams(location.search),only=query.get('output')==='1';
  if(only)document.body.className='output';
  el('name').textContent=model.title;
  document.querySelector('aside').inert=true;
  el('signal').textContent='正在准备绘制';
  const {actor,batch}=await stage(model,query.get('renderer')),output=transparentWindow(model,batch?.canvas);
  el('backend').textContent=batch?'WebGL 2':'SVG';
  document.querySelector('aside').inert=false;
  const driver=streamDriver(parameters,status);
  const {showValues,targets}=mappingPanel(parameters,driver,notify,json('profile'));
  let take;
  if(only){
    if(query.has('port'))driver.connect(query.get('port'));
  }else{
    devices(driver);take=controls(actor,output,targets);
  }
  let previous,second=0,frames=0,fps=0,start=0,tickId,animationFrames=0;
  function close(){
    cancelAnimationFrame(tickId);driver.stop();output.dispose();if(batch)batch.dispose();else actor.dispose();
  }
  function draw(ms){
    const t=ms/1000,dt=previous==null?0:t-previous;
    if(previous==null)second=start=t;
    previous=t;
    try{
      const sample=driver.frame(t,{mirror:el('mirror').checked,smoothing:+el('smooth').value/1000,volume:+el('gain').value});
      actor.input('follow',sample.pose);actor.update(dt);batch?.render();
      output.draw(sample.pose,dt);animationFrames++;
      if(!only){
        take.observe(driver.source,sample);
        el('level').value=sample.level;frames++;
        if(t-second>=.5){
          fps=Math.round(frames/(t-second));second=t;frames=0;
        }
        if(sample.calibrationExpired)notify('校准未完成，已保留上次中立位置。请正视摄像头并保持睁眼后重试。');
        if(animationFrames%5===1){
          report(driver,sample,t-start,fps);take.report();
          if(el('channels').open)showValues(sample.pose,sample.inputs);
        }
      }
      tickId=requestAnimationFrame(draw);
    }catch(error){close();notify(error.message);throw error;}
  }
  window.streamStudio={stop:driver.stop,stats:()=>({...driver.stats(),animationFrames,fps,renderer:el('backend').textContent})};
  window.addEventListener('pagehide',close,{once:true});
  tickId=requestAnimationFrame(draw);
}
