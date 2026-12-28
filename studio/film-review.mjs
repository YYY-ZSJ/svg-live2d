// 视频从工程的 0 秒开始。回编时保留送到合成器的那帧，不用点击结束时的播放进度。
export function filmReview({video,meter,previous,next,edit,onFrame}){
  let fps,last,shown,pending,watch,source,scene,end;
  const clamp=i=>Math.max(0,Math.min(last,i));
  const current=()=>clamp(Math.floor(video.currentTime*fps+1e-6));
  function present(i){
    if(!fps)return;
    shown=clamp(i);
    const t=shown/fps;
    meter.textContent='F'+shown+' · '+t.toFixed(3)+' s';
    edit.href=source+(scene?'?frame='+shown:'?time='+t);
    previous.disabled=shown===0;
    next.disabled=shown===last;
    onFrame?.(shown,t);
  }
  function seek(frame){
    if(!fps||!Number.isInteger(frame))return;
    video.pause();
    pending=clamp(frame);
    present(pending);
    // 末帧可能只有常规帧长的一小部分。
    video.currentTime=Math.min((pending+.25)/fps,(pending/fps+end)/2);
  }
  const step=delta=>seek((pending??shown??current())+delta);
  previous.onclick=()=>step(-1);
  next.onclick=()=>step(1);
  edit.onclick=edit.onauxclick=edit.oncontextmenu=()=>video.pause();
  video.addEventListener('play',()=>{pending=undefined;});
  video.addEventListener('seeked',()=>{
    if(!fps)return;
    present(current());
    pending=undefined;
  });
  video.addEventListener('ended',()=>present(last));
  if(!video.requestVideoFrameCallback)video.addEventListener('timeupdate',()=>{if(fps&&!video.seeking)present(current());});
  function stop(){
    if(watch!==undefined)video.cancelVideoFrameCallback(watch);
    watch=shown=pending=fps=undefined;
    video.pause();
    video.removeAttribute('src');
    video.load();
    edit.href=source;
  }
  return {
    open({url,editor,rate,count,duration=count/rate,byFrame=false}){
      if(fps)stop();
      fps=rate;
      last=count-1;
      scene=byFrame;
      end=duration;
      source=editor;
      video.src=url;
      present(0);
      function tick(now,frame){
        if(!fps)return;
        if(!video.seeking&&pending===undefined)present(Math.round(frame.mediaTime*fps));
        watch=video.requestVideoFrameCallback(tick);
      }
      watch=video.requestVideoFrameCallback?.(tick);
    },
    seek,stop
  };
}