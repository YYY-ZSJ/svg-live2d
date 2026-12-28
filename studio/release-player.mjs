import {openingTime,startAfterPaint} from './opening-position.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {createBatch} from './batch-stage.mjs';
import {audioClip} from './performance-wav.mjs';
import {performanceAudio} from './performance-audio.mjs';

const get=id=>document.getElementById(id);
const options=new URLSearchParams(location.search);
const pressed=(node,value)=>node.setAttribute('aria-pressed',String(value));
const seekRate=30;
let noteTimer;
function note(message,persistent=false){
  clearTimeout(noteTimer);
  get('note').textContent=message;
  if(!persistent)noteTimer=setTimeout(()=>get('note').textContent='',4800);
}

async function scene(model){
  const host=get('stage'),settings={physicsClock:'timeline',
    onEvent:detail=>host.dispatchEvent(new CustomEvent('motion',{detail,bubbles:true}))};
  let batch;
  if(options.get('render')==='webgl'&&!host.hasAttribute('data-svg-only')){
    try{
      batch=await createBatch(model,{host});
      const actor=batch.add(settings);batch.render();
      return {actor,batch};
    }catch(error){batch?.dispose();note('已切换为 SVG · '+error.message);}
  }
  return {actor:createInstance(model,{host,...settings})};
}

function bindChoices({actor,model,paint,play}){
  function add(section,id,click){
    const node=document.createElement('button');
    section.hidden=false;node.textContent=id;node.onclick=click;
    section.querySelector('.line').append(node);return node;
  }
  const list=get('outfits'),buttons=new Map();
  const outfits=new Map((model.rig.outfits??[]).map(o=>[o.id,o]));
  function refresh(){
    const {stack,required}=actor.previewWear();
    for(const [id,b] of buttons){
      pressed(b,stack.includes(id));b.disabled=required.includes(id);
    }
    list.querySelector('p').textContent=required.length?'自动穿戴 '+required.map(id=>outfits.get(id).label??id).join('、'):'';
  }
  for(const [id,{label,exclusive}] of outfits){
    buttons.set(id,add(list,label??id,()=>{
      const {requested:chosen}=actor.previewWear();
      try{
        const keep=chosen.filter(x=>x!==id&&(!exclusive||outfits.get(x).exclusive!==exclusive));
        actor.wear(chosen.includes(id)?keep:[...keep,id]);
        refresh();paint();
      }catch(error){list.querySelector('p').textContent=error.message;}
    }));
  }
  refresh();
  for(const clip of model.animation.clips??[]){
    if(audioClip(clip))continue;
    add(get('actions'),clip.label??clip.name??clip.id,()=>{
      play();actor.play(1,clip.id,{mix:.08});get('options').hidePopover();
    });
  }
  return refresh;
}

function bindStage(player,signal){
  let resume=false;
  get('full').hidden=!document.fullscreenEnabled;
  get('full').onclick=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
    catch(error){note(error.message);}
  };
  document.addEventListener('fullscreenchange',()=>get('full').textContent=document.fullscreenElement?'退出全屏':'全屏',{signal});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){resume=player.playing;player.pause();}
    else if(resume){resume=false;player.play();}
  },{signal});
  document.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();get('play').click();}
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();player.seek(Math.max(0,Math.min(player.model.animation.duration,player.actor.time+(e.key==='ArrowRight'?1:-1)/seekRate)));
    }
  },{signal});
  addEventListener('pagehide',e=>{if(!e.persisted)player.dispose();},{signal});
}

function playbackButton(playing){
  const button=get('play'),label=playing?'暂停':'播放';
  button.setAttribute('aria-label',label);
  button.querySelector('span').textContent=label;
  get('playShape').setAttribute('d',playing?'M3 1H7V15H3ZM10 1H14V15H10Z':'M3 1 15 8 3 15Z');
}

function bindTransport(player){
  const {model,actor,play,pause,seek,render}=player;
  const playButton=get('play'),position=get('position');
  playButton.disabled=position.disabled=false;position.max=model.animation.duration;
  position.oninput=()=>seek(position.valueAsNumber);
  playButton.onclick=()=>player.playing?pause():play();
  get('start').onclick=()=>seek(0);
  get('repeat').onclick=()=>{actor.setLoop(!actor.loop);render();};
}

function controls(model,{actor,batch}){
  const {duration,clips}=model.animation,position=get('position'),sound=get('sound');
  const voice=performanceAudio(note),events=new AbortController(),signal=events.signal;
  let running=false,frame,previous,audible=false,disposed=false,afterPaint;
  function paint(seeking=false){
    batch?.render();
    position.value=actor.time;
    get('clock').textContent=actor.time.toFixed(2)+' / '+duration.toFixed(2);
    pressed(get('repeat'),actor.loop);
    afterPaint?.(seeking);
  }
  function pause(){
    cancelAnimationFrame(frame);voice.stop();running=false;playbackButton(false);
  }
  function seek(time){
    pause();actor.seek(time);paint(true);
  }
  function schedule(fn=tick){frame=requestAnimationFrame(fn);}
  function tick(now){
    if(!running)return;
    const dt=Math.max(0,(now-previous)/1000);previous=Math.max(now,previous);
    actor.update(actor.loop?dt:Math.min(dt,duration-actor.time));
    if(disposed)return;
    paint();if(!running)return;
    voice.sync(model,actor.time);
    if(!actor.loop&&actor.time>=duration)pause();
    else schedule();
  }
  function begin(){
    previous=performance.now();
    if(audible)voice.start(model,actor.time);
    schedule();
  }
  function play(opening=false){
    if(disposed||running)return;
    if(actor.time>=duration){actor.seek(0);paint(true);}
    running=true;playbackButton(true);
    if(opening===true)startAfterPaint(schedule,begin);else begin();
  }
  function dispose(){
    if(disposed)return;
    disposed=true;afterPaint=null;pause();clearTimeout(noteTimer);voice.dispose();events.abort();size.disconnect();
    if(batch)batch.dispose();else actor.dispose();
    document.querySelectorAll('button,input').forEach(n=>{n.disabled=true;n.onclick=n.oninput=null;});
    delete window.svgLive2D;
  }
  const size=new ResizeObserver(()=>{if(!running&&!disposed)paint();});size.observe(get('stage'));
  get('engine').textContent=batch?'WebGL 2':'SVG';
  sound.hidden=!clips?.some(audioClip);
  sound.onclick=()=>{
    audible=!audible;pressed(sound,audible);
    if(!audible)voice.stop();
    else if(!running)play();
    else if(previous!=null)voice.start(model,actor.time);
  };
  const refreshOutfits=bindChoices({actor,model,paint,play});paint();
  function attach(fn){
    if(disposed||afterPaint||typeof fn!=='function')throw Error('无法挂接播放器');
    afterPaint=fn;return {signal,refreshOutfits};
  }
  const player={model,actor,play,pause,seek,dispose,attach,render:paint,audioState:voice.state,
    get playing(){return running;},get stats(){return batch?.stats;}};
  bindTransport(player);bindStage(player,signal);
  const start=openingTime(options,duration);
  if(start!=null)seek(start);
  if(start==null?options.get('autoplay')!=='0':options.get('autoplay')==='1')play(true);
  return player;
}

async function open(){
  const model=loadModel(get('model').textContent);
  document.title=get('title').textContent=model.title||'SVG Live2D';
  const choices=document.querySelectorAll('button[data-bg]');
  function background(name){
    document.body.dataset.bg=name;
    for(const b of choices)pressed(b,b.dataset.bg===name);
  }
  for(const b of choices)b.onclick=()=>background(b.dataset.bg);
  const clean=options.get('clean')==='1';
  document.body.classList.toggle('clean',clean);
  background(clean||options.get('transparent')==='1'?'transparent':'light');
  window.svgLive2D=controls(model,await scene(model));
}
export const ready=open().catch(error=>{document.body.classList.remove('clean');note(error.message,true);})
  .finally(()=>{document.body.style.visibility='';});
