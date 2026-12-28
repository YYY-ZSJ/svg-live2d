import {loadModel,createInstance} from './web-runtime.mjs';
import {performanceAudio} from './performance-audio.mjs';
import {timelinePlayback} from './timeline-playback.mjs';

const el=id=>document.getElementById(id);
const format=t=>t.toFixed(3);

function adjacent(frames,t,next){
  const origin=frames[0].time;
  let lo=0,hi=frames.length;
  while(lo<hi){
    const i=(lo+hi)>>>1,at=frames[i].time-origin;
    if(next?at<=t+1e-9:at<t-1e-9)lo=i+1;
    else hi=i;
  }
  return frames[next?Math.min(lo,frames.length-1):Math.max(0,lo-1)].time-origin;
}

export function takePlayer(observe,notify){
  const position=el('position'),button=el('play'),voice=performanceAudio(notify);
  const clock=timelinePlayback({voice,seek:draw,pause,notify});
  let left,right,source,master,frames,model,time=0;
  function pause(){
    clock.stop();button.textContent='播放';button.setAttribute('aria-pressed','false');
  }
  function toggle(){
    if(!model||clock.playing)return pause();
    const until=model.animation.duration;
    clock.start(model,time,{from:0,until,elapsed:time>=until?0:time});
    button.textContent='暂停';button.setAttribute('aria-pressed','true');
  }
  function draw(t,jump=false){
    const delta=t-time;
    const pose=actor=>(jump||delta<0?actor.seek(t):actor.update(delta)).pose;
    const original=pose(left),edited=pose(right);
    time=t;position.value=t;
    el('clock').textContent=format(t)+' / '+format(model.animation.duration)+' s';
    el('cursor').style.left=t/model.animation.duration*100+'%';
    observe(original,edited);
  }
  function seek(t){
    if(!model)return;
    pause();draw(Math.min(model.animation.duration,Math.max(0,t)),true);
  }
  function step(next){
    if(frames)seek(adjacent(frames,time,next));
  }
  function open(original,edited,take,at){
    const duration=take?.duration??original.animation.duration;
    // The comparison ends on the recorded pose even when the source movie continues.
    const view=data=>({...data,animation:{...data.animation,duration,loop:false}});
    const make=(asset,id)=>createInstance(asset,{host:el(id),physicsClock:'timeline'});
    const reuse=original===source&&duration===model?.animation.duration;
    const raw=reuse?master:loadModel(view(original));
    const next=edited===original?raw:loadModel(view(edited));
    const a=reuse?left:make(raw,'original');
    let b;
    try{b=make(next,'edited');}
    catch(error){if(!reuse)a.dispose();throw error;}
    pause();
    if(!reuse)left?.dispose();
    right?.dispose();
    source=original;master=raw;left=a;right=b;model=next;frames=take?.frames;
    position.max=duration;position.disabled=button.disabled=false;
    el('previous').disabled=el('next').disabled=!frames;
    seek(at);
  }
  button.onclick=toggle;
  position.oninput=()=>seek(position.valueAsNumber);
  el('previous').onclick=()=>step(false);
  el('next').onclick=()=>step(true);
  el('chart').onclick=e=>{
    const rect=e.currentTarget.getBoundingClientRect();
    if(model)seek((e.clientX-rect.x)/rect.width*model.animation.duration);
  };
  document.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.target.closest('button,input,summary'))return;
    if(e.key===' '){e.preventDefault();toggle();}
    if(frames&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();step(e.key==='ArrowRight');}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  addEventListener('pagehide',e=>{
    pause();
    if(!e.persisted){left?.dispose();right?.dispose();voice.dispose();}
  });
  return {open,seek,pause,get time(){return time;}};
}
