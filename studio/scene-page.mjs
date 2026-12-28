import {openingFrame} from './opening-position.mjs';
import {locate,totalFrames} from './scene-model.mjs';
import {movieReview} from './scene-review.mjs';
import {sceneRecovery} from './scene-recovery.mjs';
import {filmHistory,rateFrame} from './scene-edit.mjs';
import {sceneTimeline} from './scene-timeline.mjs';
import {sceneStage} from './scene-stage.mjs';
import {sceneMix,sceneClock,waveformSeconds} from './scene-audio.mjs';
import {fields} from './scene-input.mjs';
import {showBackground,showAudio} from './scene-layers.mjs';
import {showCaptions} from './scene-caption-panel.mjs';
import {showTransform} from './scene-transform.mjs';
import {stageDrag} from './scene-drag.mjs';
import {setupLibrary,drawLibrary} from './scene-library.mjs';
import {deliveryPanel,waveFile} from './scene-delivery.mjs';
import {sceneAudioRange,scenePackage,frameRows} from './scene-package.mjs';

const el=id=>document.getElementById(id);
const renderOnly=new URLSearchParams(location.search).has('scene-export');
function notify(message,bad=false){
  const dialog=document.querySelector('dialog[open]');
  const output=dialog?.querySelector('output')??el('notice');
  output.textContent=message;output.toggleAttribute('data-error',bad);
}
const run=fn=>async e=>{try{await fn(e);}catch(error){notify(error.message,true);}};
const state={frame:0,focus:null,actor:0,tab:'actor',captionBus:'film',model:null,cue:0,layer:0,bus:'shot',range:[0,1]};
let history,stage,samples,report,mountActor,selected=-1;
const timeline=sceneTimeline(el('timeline'),{context,notify,run,redraw:drawTimeline});
const clock=sceneClock((frame,ended)=>{
  if(frame!==state.frame){state.frame=frame;redraw();}
  if(ended)refresh();
},()=>{
  el('play').textContent='播放';
});
const review=movieReview({get:context,button:el('reviewMode'),stage:el('stage'),fail:message=>notify(message,true),
  finish(){stop();refresh();},
  mark(frame){
    state.frame=frame;
    const at=locate(film(),frame);
    const count=at.shot.actors.filter(a=>at.local>=a.start&&at.local<a.end).length;
    displayFrame(at,count);
  }});
function stop(){
  clock.stop();
  if(review.stop())redraw();
}
function setReview(blob,options){stop();return review.install(blob,options);}
const film=()=>history.film;
const recovery=sceneRecovery({load,run,stop});
function context(){
  return {film:film(),state,stage,at:locate(film(),state.frame,state.focus),view:report?.view,frame:state.frame,range:state.range,
    host:el('properties'),edit,seek,run,refresh,redraw,stop,setReview};
}
function redraw(preview){
  report=stage.draw(state.frame,el('transparent').checked,preview,state.focus);
  displayFrame();
}
function displayFrame(at=report,count=at.actors.filter(r=>r.active).length){
  const m=film(),t=state.frame;
  const {index,local}=at;
  el('clock').textContent=(t/m.fps).toFixed(3)+' s  /  '+t+' f';
  el('shotTitle').textContent=(index+1)+'   '+m.shots[index].name;
  el('focus').textContent='幕内 '+local+' f · '+count+' 个角色';
  const blend=at.blend,other=el('otherShot');
  other.hidden=!blend;
  if(blend){
    const target=index===blend.current.index?blend.previous:blend.current;
    other.textContent='改第 '+(target.index+1)+' 幕';
    other.onclick=run(()=>seek(t,target.index));
  }
  if(timeline.mark(t))drawTimeline();
  if(selected!==index&&(clock.playing||review.playing))refresh();
}
function fit(){
  if(!stage)return;
  const {width,height}=film(),board=el('board'),frame=el('frame');
  const k=Math.min((board.clientWidth-30)/width,(board.clientHeight-30)/height);
  frame.style.width=width*k+'px';frame.style.height=height*k+'px';
  el('stage').style.transform='scale('+k+')';
}
function drawTimeline(){
  if(!stage||renderOnly)return;
  review.sync();
  const m=film(),n=totalFrames(m);
  timeline.draw(m,locate(m,state.frame,state.focus).index,state.actor,state.range,samples);
  el('duration').textContent=n+' 帧 · '+(n/m.fps).toFixed(2)+' s';
  el('range').textContent='[ '+state.range.join(' , ')+' )';
  timeline.mark(state.frame);
}
function refresh(){
  const ctx=context(),{at,host}=ctx;
  selected=at.index;state.actor=Math.min(state.actor,Math.max(0,at.shot.actors.length-1));
  drawLibrary(ctx);
  el('undo').disabled=!history.canUndo;el('redo').disabled=!history.canRedo;
  host.replaceChildren();
  for(const n of document.querySelectorAll('[data-tab]'))n.classList.toggle('active',n.dataset.tab===state.tab);
  const panel={actor:showTransform,camera:showTransform,background:showBackground,sound:showAudio,captions:showCaptions};
  panel[state.tab](ctx,fields(host,run));drawTimeline();
}
function seek(frame,focus=null){
  stop();state.focus=focus;state.frame=Math.min(totalFrames(film())-1,Math.max(0,frame));redraw();refresh();
}
function prepare(m){
  const nextSamples=!renderOnly&&totalFrames(m)<=m.fps*waveformSeconds?sceneMix(m):null;
  const nextStage=sceneStage(el('stage'),m,{mountActor,onError:error=>notify(error.message,true)});
  const nextReport=nextStage.draw(Math.min(state.frame,totalFrames(m)-1),el('transparent').checked,null,state.focus);
  return {stage:nextStage,samples:nextSamples,report:nextReport};
}
function rebuild(resetRange=false,prepared){
  const m=film(),n=totalFrames(m);
  if(resetRange||state.range[1]>n)state.range=[0,n];
  state.frame=Math.min(state.frame,n-1);
  const next=prepared??prepare(m);
  stage?.close();
  ({stage,samples,report}=next);fit();displayFrame();refresh();
}
function setActorRenderer(factory){
  if(factory!=null&&typeof factory!=='function')throw Error('请传入角色画布工厂或 null');
  stop();
  const prior=mountActor;
  mountActor=factory;
  try{rebuild();review.clear();}
  catch(error){mountActor=prior;rebuild();throw error;}
}
function retime(before,next){
  if(before.fps===next.fps)return false;
  const at=n=>rateFrame(n,before.fps,next.fps),end=totalFrames(next);
  state.frame=Math.min(at(state.frame),end-1);
  const [from,to]=state.range;
  const a=at(from),b=to===totalFrames(before)?end:Math.min(end,at(to));
  state.range=a<b?[a,b]:[0,end];
  return true;
}
function edit(change,message){
  stop();
  const index=locate(film(),state.frame,state.focus).index,old={...state},before=film();
  try{
    let prepared;
    let changedRate;
    history.edit(f=>change(f,f.shots[index]),next=>{
      changedRate=retime(before,next);prepared=prepare(next);
    });
    rebuild(!changedRate&&totalFrames(film())!==totalFrames(before),prepared);notify(message);
  }catch(e){
    Object.assign(state,old);
    if(film()!==before)history.undo();
    rebuild();
    throw e;
  }
  recovery.save(film(),state);
}
function load(m,saved){
  stop();
  const old=history,previous={...state};
  try{
    history=filmHistory(m);
    const frame=old?0:openingFrame(new URLSearchParams(location.search),totalFrames(m))??0;
    Object.assign(state,{frame,focus:null,actor:0,tab:'actor',captionBus:'film',model:null,layer:0,cue:0});
    if(saved){
      const [a,b]=saved.range,n=totalFrames(m);
      if(![a,b,saved.frame].every(Number.isInteger)||a<0||b>n||a>=b||saved.frame<0||saved.frame>=n)
        throw Error('本机记录中的帧或选区无效，请先另存后打开');
      state.frame=saved.frame;state.range=[a,b];
    }
    rebuild(!saved);timeline.reset();recovery.opened();notify((saved?'已恢复副本 · ':'已载入 ')+m.shots.length+' 幕 · 点击时间线定位');
  }catch(e){
    if(old){history=old;Object.assign(state,previous);rebuild();}
    throw e;
  }
}

function setRange(a,b){
  if(a>=b)throw Error('入点必须早于出点');
  stop();state.range=[a,b];drawTimeline();
}
function setupPanes(){
  const buttons=el('panes').querySelectorAll('button'),narrow=matchMedia('(max-width:899px)');
  for(const button of buttons)button.onclick=()=>{
    document.body.dataset.pane=button.getAttribute('aria-controls');
    for(const tab of buttons)tab.setAttribute('aria-pressed',String(tab===button));
    if(document.body.dataset.pane==='cut')drawTimeline();
  };
  function placeNotice(){
    const notice=el('notice');
    if(narrow.matches)el('transport').after(notice);
    else el('setStart').before(notice);
  }
  narrow.onchange=placeNotice;placeNotice();
}
function setupTransport(){
  // Keep the browser's post-fling tap suppression off the buttons following a touch drag.
  for(const surface of [el('frame'),el('timeline')]){
    surface.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault();},{passive:false});
  }
  el('prev').onclick=run(()=>seek(state.frame-1,state.focus));el('next').onclick=run(()=>seek(state.frame+1,state.focus));
  el('play').onclick=run(async()=>{
    if(clock.playing||review.playing){stop();refresh();return;}
    state.focus=null;
    const [a,b]=state.range,loop=el('loop').checked;
    const start=loop||state.frame<a||state.frame>=b-1?a:state.frame;
    const muted=el('mute').checked;
    if(review.enabled)await review.play(start,loop,muted);
    else await clock.play(samples??sceneMix(film(),start,b),film().fps,start,b,loop,muted,samples?0:start);
    if(clock.playing||review.playing)el('play').textContent='暂停';
  });
  el('mute').onchange=el('loop').onchange=()=>{stop();refresh();};
  el('setStart').onclick=run(()=>setRange(state.frame,state.range[1]));
  el('setEnd').onclick=run(()=>setRange(state.range[0],state.frame+1));
  el('all').onclick=()=>setRange(0,totalFrames(film()));
  el('oneShot').onclick=()=>{const {start,shot}=locate(film(),state.frame,state.focus);setRange(start,start+shot.frames);};
  for(const id of ['undo','redo'])el(id).onclick=run(()=>{
    stop();
    state.focus=null;
    const before=film(),next=history[id]();
    rebuild(!retime(before,next)&&totalFrames(before)!==totalFrames(next));notify(id==='undo'?'已撤销':'已重做');
    if(before!==next)recovery.save(next,state);
  });
  el('transparent').onchange=()=>{stop();review.sync();redraw();};el('guides').onchange=()=>el('grid').hidden=!el('guides').checked;
  document.onkeydown=e=>{
    if(document.querySelector('dialog[open]')||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
    if(e.key==='Escape'){timeline.cancel();return;}
    const key=e.ctrlKey||e.metaKey?{z:'undo',y:'redo',s:'save'}[e.key]:{' ':'play',ArrowRight:'next',ArrowLeft:'prev'}[e.key];
    if(key){e.preventDefault();el(key).click();}
  };
}
function info(){
  const {width,height,title,fps,shots,models}=film();
  return {width,height,title,fps,shots:shots.length,models:models.length,frames:totalFrames(film())};
}
try{
  setupPanes();setupTransport();setupLibrary(context,load,run);deliveryPanel(context);
  stageDrag(el('frame'),context,redraw,run);
  for(const b of document.querySelectorAll('[data-tab]'))b.onclick=run(()=>{
    stop();
    if(b.dataset.tab==='captions'&&state.tab!=='captions'){
      const {shot,local}=context().at;
      const active=(rows,t)=>rows?.some(c=>c.start<=t&&t<c.end);
      if(active(shot.captions,local))state.captionBus='shot';
      else if(active(film().captions,state.frame))state.captionBus='film';
    }
    state.tab=b.dataset.tab;refresh();
  });
  for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
  load(JSON.parse(el('film').textContent));el('film').remove();
  const size=new ResizeObserver(()=>{fit();drawTimeline();});
  size.observe(el('board'));size.observe(el('timeline'));
  window.sceneDesk={info,setActorRenderer,setReview,ready:()=>stage.ready(),snapshot:()=>structuredClone(film()),seek,
    observe:()=>review.playing?{frame:state.frame,index:locate(film(),state.frame).index,review:true}:({
      frame:state.frame,index:report.index,
    camera:report.camera,actors:report.actors.filter(r=>r.active).map(r=>({time:r.time,pose:r.report.pose,bones:r.report.modeling.bones,mat:r.mat}))}),
    impact:probe=>stage.impact(probe),png:(...args)=>stage.png(...args),wav:(a,b)=>waveFile(film(),a,b),
    audioRange:(a,b)=>sceneAudioRange(film(),a,b),
    archive:(...args)=>scenePackage(film(),...args),frameRows:(...args)=>frameRows(film(),...args)};
}catch(e){window.sceneError=e.message;notify(e.message,true);console.error(e);}
