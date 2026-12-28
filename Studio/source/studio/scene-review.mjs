import {totalFrames} from './scene-model.mjs';

function loadVideo(blob){
  const video=document.createElement('video');
  if(!video.requestVideoFrameCallback)throw Error('浏览器不支持逐帧回看');
  video.muted=true;video.playsInline=true;video.hidden=true;video.preload='auto';
  video.className='reviewMovie';
  const loaded=new Promise((resolve,reject)=>{
    video.onloadeddata=resolve;
    video.onerror=()=>reject(Error('浏览器不能解码这段回看影片'));
  });
  video.src=URL.createObjectURL(blob);
  return {video,loaded};
}
function release(video){
  video.onended=video.onerror=video.onloadeddata=video.onpointerdown=null;
  video.pause();
  URL.revokeObjectURL(video.src);
  video.remove();video.removeAttribute('src');video.load();
}

// Keep the review outside the editable film, recovery and all export paths.
export function movieReview({get,button,stage,mark,finish,fail}){
  let slot,chosen=true,playing=false,version=0;
  function stop(){
    if(!playing)return false;
    playing=false;
    const {video}=slot;
    video.pause();video.hidden=true;stage.hidden=false;
    if(slot.tick!=null)video.cancelVideoFrameCallback(slot.tick);
    return true;
  }
  function clear(){
    version++;
    stop();
    if(slot)release(slot.video);
    slot=null;button.hidden=true;
  }
  function sync(){
    if(!slot)return;
    const {film,range:[a,b]}=get();
    if(film!==slot.film){clear();return;}
    const exact=a===slot.start&&b===slot.end&&slot.transparent===document.getElementById('transparent').checked;
    button.disabled=!exact;
    button.setAttribute('aria-pressed',String(exact&&chosen));
    button.textContent=exact&&chosen?'回看':'实时';
    button.title=(exact?'点击切换实时绘制与成片回看':'恢复对应选区和背景后可回看')+
      ' · '+slot.start+' 至 '+(slot.end-1)+' 帧 · '+(slot.transparent?'透明':'有背景');
  }
  async function install(blob,{start=0,end,transparent=false}={}){
    if(blob===null){clear();return;}
    const {film}=get(),count=totalFrames(film);
    end??=count;
    if(!(blob instanceof Blob)||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>count||
       start>=end||typeof transparent!=='boolean')throw Error('请提供回看影片和有效的帧区间');
    const attempt=++version,{video,loaded}=loadVideo(blob);
    try{
      await loaded;
      if(version!==attempt||get().film!==film)throw Error('工程已变化，未采用这段回看影片');
      if(video.videoWidth!==film.width||video.videoHeight!==film.height||
        !Number.isFinite(video.duration)||Math.abs(video.duration*film.fps-(end-start))>.5)
        throw Error('回看影片画幅或时长不匹配');
    }catch(e){release(video);throw e;}
    clear();
    slot={film,video,start,end,transparent};
    video.onpointerdown=e=>{e.stopPropagation();finish();};
    video.onended=()=>{if(playing){mark(end-1);finish();}};
    video.onerror=()=>{finish();clear();fail('回看解码中断，已返回实时绘制');};
    stage.after(video);
    chosen=true;button.hidden=false;sync();
    return {start,end,transparent};
  }
  async function play(frame,loop,muted){
    const {video,start,end,film}=slot;
    video.loop=loop;video.muted=muted;video.currentTime=(frame-start)/film.fps;
    const token=slot;
    function tick(_,metadata){
      if(!playing||slot!==token)return;
      const i=Math.round(metadata.mediaTime*film.fps);
      mark(Math.min(end-1,start+i));
      slot.tick=video.requestVideoFrameCallback(tick);
    }
    playing=true;
    try{
      slot.tick=video.requestVideoFrameCallback(tick);
      await video.play();
      if(playing&&slot===token){video.hidden=false;stage.hidden=true;}
    }catch(error){
      if(!playing||slot!==token)return;
      stop();throw error;
    }
  }
  button.onclick=()=>{finish();chosen=!chosen;sync();};
  return {install,clear,play,stop,sync,get playing(){return playing;},get enabled(){return !!slot&&chosen&&!button.disabled;}};
}
