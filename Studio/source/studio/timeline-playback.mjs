import {motionEventCursor} from './motion-events.mjs';
import {playbackTime} from './motion-runtime.mjs';
import {startAfterPaint} from './opening-position.mjs';

// Only the currently scheduled frame owns the transport. Event callbacks may
// replace it by seeking, editing the document or starting another interval.
export function timelinePlayback({voice,seek,pause,notify}){
  let frame=null,previewing=false;
  function stop(){
    if(frame!==null)cancelAnimationFrame(frame);
    frame=null;previewing=false;voice.stop();
  }
  function start(model,time,clock={},draw=seek){
    const from=clock.from??time,end=clock.until,initial=clock.elapsed??(end!=null?from:time);
    if(end!=null&&!(end>from&&from>=0&&end<=model.animation.duration))throw Error('循环范围超出动作时长');
    let cursor=motionEventCursor(model,from,{includeStart:clock.includeStart??time===0});
    let ownFrame,origin;
    const current=()=>ownFrame===frame;
    function emit(elapsed){
      for(const detail of cursor.advance(elapsed)){
        if(!current())return;
        window.dispatchEvent(new CustomEvent('studio-motion-event',{detail}));
      }
    }
    function schedule(fn=tick){frame=requestAnimationFrame(fn);ownFrame=frame;}
    function tick(now){
      if(!current())return;
      try{
        let elapsed=Math.max(initial,(now-origin)/1000);
        if(end!=null&&elapsed>=end){
          emit(end);
          if(!current())return;
          elapsed=from+(elapsed-end)%(end-from);
          origin=now-elapsed*1000;cursor=motionEventCursor(model,from,{includeStart:true});
          voice.start(model,elapsed);
        }
        const sampled=playbackTime(model,elapsed);
        draw(sampled.time);voice.sync(model,elapsed);emit(elapsed);
        if(!current())return;
        if(sampled.ended)pause();else schedule();
      }catch(e){if(current())pause();notify(e.message);}
    }
    function begin(){
      origin=performance.now()-1000*initial;
      voice.start(model,initial);schedule();
    }
    if(clock.opening)startAfterPaint(schedule,begin);else begin();
  }
  // Audition the source recording once, independent of layer rates, mix and event callbacks.
  function audition(model,clip,from,until,draw){
    if(!(from>=0&&from<until&&until<=clip.duration))throw Error('试听范围超出片段');
    const layer={id:'solo',clip:clip.id,start:0,end:until,offset:0,rate:1,weight:1,enabled:true};
    const animation={duration:until,loop:false,clips:[{...clip,events:[]}],layers:[layer]};
    start({animation,resources:model.resources},from,{},draw);
    previewing=true;
  }
  return {start,stop,audition,get playing(){return frame!==null;},get onTimeline(){return frame!==null&&!previewing;}};
}
