import {loadModel,createInstance} from './runtime/web-runtime.mjs';
import {performanceAudio} from './runtime/performance-audio.mjs';
const get=id=>document.getElementById(id),model=loadModel(get('model').textContent),host=get('stage');
const actor=createInstance(model,{host}),voice=performanceAudio(console.warn),syllables=document.querySelectorAll('b');
let paused=false,sound=false,last;
get('audio').disabled=!model.resources;
function sync(){
  if(sound&&!paused)voice.start(model,actor.elapsed);else voice.stop();
  get('audio').textContent=sound?'关闭语音':'播放语音';get('pause').textContent=paused?'继续':'暂停';
}
get('audio').onclick=()=>{sound=!sound;if(sound)paused=false;sync();};
get('pause').onclick=()=>{paused=!paused;sync();};
function track(e){
  const r=host.getBoundingClientRect(),unit=v=>Math.max(-1,Math.min(1,v*2-1));
  const yaw=unit((e.clientX-r.left)/r.width),pitch=unit((e.clientY-r.top)/r.height);
  actor.input('pointer',{yaw,pitch,gaze:yaw},{smoothing:.08,release:.22});
}
host.onpointerdown=e=>{host.setPointerCapture(e.pointerId);track(e);};
host.onpointermove=e=>{if(host.hasPointerCapture(e.pointerId))track(e);};
host.onlostpointercapture=()=>actor.release('pointer');
function tick(now){
  if(!paused){
    actor.update((now-(last??now))/1000);
    const time=actor.elapsed%4;
    if(sound)voice.sync(model,actor.elapsed);
    syllables.forEach((n,i)=>n.classList.toggle('active',i===Math.floor(time)&&time-i<.55));
    document.querySelector('output').textContent=time.toFixed(2)+' / 4.00 秒';
  }
  last=now;requestAnimationFrame(tick);
}
window.avatar=actor;requestAnimationFrame(tick);
