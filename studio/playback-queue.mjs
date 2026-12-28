import {motionEventsBetween} from './motion-events.mjs';

function entry(clip,{mask,mix=0,weight=1,loop=false,mode='override'}={}){
  if(!clip)throw Error('片段不存在');
  if(!Number.isFinite(mix)||mix<0||!Number.isFinite(weight)||weight<0||weight>1||
    !['add','override'].includes(mode)||typeof loop!=='boolean'||mask!==undefined&&!Array.isArray(mask))
    throw Error('轨道的混合、循环或遮罩无效');
  return {clip,mask:mask&&new Set(mask),mix,weight,loop,mode,time:0,entered:false};
}
function layer(e){
  const {clip,time,weight,mix,mask,mode}=e;
  return {clip:clip.id,local:e.loop?time%clip.duration:Math.min(time,clip.duration),
    ...(clip.mix?{timing:{age:time,left:e.loop?Infinity:Math.max(0,clip.duration-time)}}:{}),
    weight:weight*(mix?Math.min(1,time/mix):1),mode,mask};
}
export function playbackQueue(clips=[],emit){
  const tracks=new Map(),terminal=new Map(),byId=new Map(clips.map(c=>[c.id,c])),mixes=new Map();
  function lifecycle(type,track,e){emit({type,track,clip:e.clip.id,time:e.time});}
  function start(track,state,next,interrupt){
    const old=state.current;
    if(old){
      lifecycle(interrupt?'interrupt':'end',track,old);
      const duration=mixes.get(old.clip.id)?.get(next.clip.id)??next.mix;
      next.mix=duration;
      state.fade=duration?{...layer(old),duration}:null;
    }
    state.current=next;tracks.set(track,state);lifecycle('start',track,next);
  }
  function play(track,id,options,append=false){
    if(!Number.isSafeInteger(track)||track<0)throw Error('轨道编号需要非负整数');
    terminal.delete(track);
    const next=entry(byId.get(id),options),state=tracks.get(track)??{pending:[]};
    if(append&&state.current)state.pending.push(next);
    else{state.pending=[];start(track,state,next,true);}
  }
  function clear(track){
    terminal.delete(track);
    const state=tracks.get(track);if(!state)return;
    tracks.delete(track);lifecycle('interrupt',track,state.current);
  }
  function advance(track,state,dt){
    while(state.current){
      const e=state.current,{clip}=e,d=clip.duration;
      const stop=!e.loop||state.pending.length;
      const end=e.loop?(Math.floor(e.time/d)+1)*d:d;
      const next=stop?Math.min(end,e.time+dt):e.time+dt;
      const range={animation:{events:clip.events,duration:d,loop:e.loop&&!stop}};
      const origin=e.loop&&stop?end-d:0;
      if(e.weight)for(const event of motionEventsBetween(range,e.time-origin,next-origin,{includeStart:!e.entered}))
        emit({...event,type:'event',track,clip:clip.id});
      dt-=next-e.time;e.time=next;e.entered=true;
      if(!stop||next<end)break;
      if(!state.pending.length){
        // An update landing on the endpoint must still display the final authored key.
        if(dt<=1e-10)terminal.set(track,state);
        tracks.delete(track);lifecycle('end',track,e);break;
      }
      start(track,state,state.pending.shift(),false);
    }
  }
  function layers(){
    const output=[];
    for(const [,state] of [...tracks,...terminal].sort(([a],[b])=>a-b)){
      const {fade,current:e}=state;
      if(fade&&e.time<fade.duration)output.push({...fade,weight:fade.weight*(1-e.time/fade.duration)});
      output.push(layer(e));
    }
    return output;
  }
  return {play,queue:(track,id,opts)=>play(track,id,opts,true),clear,layers,
    advance(dt){terminal.clear();for(const [id,state] of [...tracks])advance(id,state,dt);},
    setMix(from,to,seconds){
      if(!byId.has(from)||!byId.has(to)||!Number.isFinite(seconds)||seconds<0)throw Error('片段过渡无效');
      if(!mixes.has(from))mixes.set(from,new Map());mixes.get(from).set(to,seconds);
    },
    reset(){tracks.clear();terminal.clear();}
  };
}
