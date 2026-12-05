import {layerPlacement,playbackTime} from './motion-runtime.mjs';
import {resourceWav} from './performance-wav.mjs';

export function voicePosition(layer,clip,time,duration) {
    const placed=layerPlacement(layer,clip,time,duration);
    if(!placed)return null;
    const phase=layer.offset+(time-layer.start)*layer.rate;
    if(!layer.loop&&(phase<0||phase>clip.duration||(phase===clip.duration&&layer.rate>0)||(phase===0&&layer.rate<0)))return null;
    const position=layer.rate<0?clip.duration-placed.local:placed.local;
    return {id:layer.id,uri:clip.performance.uri,sha256:clip.performance.sha256,position:layer.loop?position%clip.duration:position,
      clipTime:placed.local,rate:layer.rate,weight:placed.weight,loop:layer.loop,duration:clip.duration};
}
export function voicePositions(model,time) {
  const {animation}=model,positions=[];
  for(const layer of animation.layers??[]){
    const clip=animation.clips?.find(c=>c.id===layer.clip);
    if(clip?.performance?.kind!=='wav-envelope')continue;
    const v=voicePosition(layer,clip,time,animation.duration);if(v)positions.push(v);
  }
  return positions;
}

// Use the same PCM channels as the generator. Reversed clips read a reversed buffer.
function webBuffer(context,wav,reverse) {
  const rate=wav.rate>=8000&&wav.rate<=96000?wav.rate:context.sampleRate;
  const frames=Math.max(1,Math.round(wav.duration*rate)),buffer=context.createBuffer(wav.channels,frames,rate);
  for(let c=0;c<wav.channels;c++){
    const ch=buffer.getChannelData(c);
    for(let i=0;i<frames;i++){
      const at=(reverse?frames-1-i:i)*wav.rate/rate,j=Math.min(wav.frames-1,Math.floor(at)),u=at-j;
      ch[i]=rate===wav.rate?wav.sample(j,c):wav.sample(j,c)*(1-u)+wav.sample(Math.min(j+1,wav.frames-1),c)*u;
    }
  }
  return buffer;
}

export function performanceAudio(notify) {
  let context,enabled=false,elapsed=0,lastClock=null;
  const voices=new Map(),buffers=new WeakMap();
  function silence(id) {
    const old=voices.get(id);
    old.source.stop();old.source.disconnect();old.gain.disconnect();voices.delete(id);
  }
  function stop(){enabled=false;lastClock=null;for(const id of [...voices.keys()])silence(id);}
  function begin(resource,v){
    const reverse=v.rate<0,byDirection=buffers.get(resource)??new Map();
    if(!byDirection.has(reverse)){byDirection.set(reverse,webBuffer(context,resourceWav(resource),reverse));buffers.set(resource,byDirection);}
    const source=context.createBufferSource(),gain=context.createGain();
    source.buffer=byDirection.get(reverse);source.loop=v.loop;source.playbackRate.value=Math.abs(v.rate);
    gain.gain.value=v.weight;source.connect(gain).connect(context.destination);
    const when=context.currentTime;source.start(when,Math.min(source.buffer.duration,v.position));
    const voice={source,gain,when,initial:v.position,rate:v.rate,sha256:v.sha256,loop:v.loop,duration:v.duration};
    voices.set(v.id,voice);return voice;
  }
  const position=voice=>{
    const local=voice.initial+(context.currentTime-voice.when)*Math.abs(voice.rate);
    return voice.loop?local%voice.duration:Math.min(local,voice.duration);
  };
  function sync(model,seconds){
    elapsed=seconds;
    if(!enabled||context.state!=='running')return;
    const time=playbackTime(model,seconds),desired=voicePositions(model,time.time),wanted=new Set(desired.map(v=>v.id));
    const wrapped=lastClock!==null&&time.time<lastClock;
    lastClock=time.time;
    try{
      for(const id of [...voices.keys()])if(!wanted.has(id))silence(id);
      for(const v of desired){
        let current=voices.get(v.id);
        if(current){
          let error=Math.abs(position(current)-v.position);
          if(v.loop)error=Math.min(error,Math.abs(v.duration-error));
          if(wrapped||current.sha256!==v.sha256||current.rate!==v.rate||current.loop!==v.loop||error>.075*Math.max(1,Math.abs(v.rate))){
            silence(v.id);current=null;
          }
        }
        current??=begin(model.resources[v.uri],v);
        current.clipTime=v.clipTime;current.gain.gain.value=v.weight;
      }
    }catch(e){stop();notify?.('录音播放失败 · '+e.message);}
  }
  function start(model,seconds){
    stop();elapsed=seconds;
    if(!model.animation.clips?.some(c=>c.performance?.kind==='wav-envelope'))return;
    try{
      context??=new AudioContext({latencyHint:'interactive'});enabled=true;
      if(context.state!=='running'){
        if(navigator.userActivation&&!navigator.userActivation.hasBeenActive)notify?.('浏览器等待手势播放录音，请点击播放');
        context.resume().catch(e=>{stop();notify?.(e.message);});
      }
      sync(model,seconds);
    }catch(e){stop();notify?.('无法启用录音播放 · '+e.message);}
  }
  function state(){return {enabled,context:context?.state??'idle',elapsed,voices:[...voices].map(([id,v])=>({id,sha256:v.sha256,rate:v.rate,clipTime:v.clipTime,
    audioTime:v.rate<0?v.duration-position(v):position(v),gain:v.gain.gain.value}))};}
  return {start,sync,stop,state};
}
