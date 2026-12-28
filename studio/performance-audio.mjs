import {playbackTime} from './motion-runtime.mjs';
import {audioClip,resourceWav,stereoBalance} from './performance-wav.mjs';
import {planVoices,scheduleGain} from './audio-schedule.mjs';

export {voicePosition} from './audio-schedule.mjs';
export const voicePositions=(model,time)=>planVoices(model,time).map(p=>p.v);

// Prepare onsets before a slow drawing frame can skip a short transient.
const lookAhead=.15,driftLimit=.075;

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

function routeStereo(context,gain,channels,pan){
  if(!pan){gain.connect(context.destination);return [];}
  if(channels>2)throw Error('调整左右平衡前请先将多声道录音缩混为立体声');
  const split=context.createChannelSplitter(channels),merge=context.createChannelMerger(2);
  gain.connect(split);
  const sides=stereoBalance(pan).map((value,i)=>{
    const side=context.createGain();side.gain.value=value;
    split.connect(side,Math.min(i,channels-1));side.connect(merge,0,i);
    return side;
  });
  merge.connect(context.destination);
  return [split,...sides,merge];
}

export function performanceAudio(notify) {
  let context,enabled=false,elapsed=0,lastClock=null;
  const voices=new Map(),buffers=new WeakMap();
  function silence(id) {
    const old=voices.get(id);
    old.source.stop();old.source.disconnect();old.gain.disconnect();
    for(const node of old.route)node.disconnect();
    voices.delete(id);
  }
  function stop(){enabled=false;lastClock=null;for(const id of [...voices.keys()])silence(id);}
  function begin(resource,plan,now){
    const {v,start,layer,delay}=plan,when=now+delay;
    const reverse=v.rate<0,byDirection=buffers.get(resource)??new Map();
    if(!byDirection.has(reverse)){byDirection.set(reverse,webBuffer(context,resourceWav(resource),reverse));buffers.set(resource,byDirection);}
    const source=context.createBufferSource(),gain=context.createGain();
    source.buffer=byDirection.get(reverse);source.loop=v.loop;source.playbackRate.value=Math.abs(v.rate);
    scheduleGain(gain.gain,plan,when);source.connect(gain);
    const route=routeStereo(context,gain,source.buffer.numberOfChannels,v.pan);
    source.start(when,Math.min(source.buffer.duration,v.position));
    source.stop(when+layer.end-start);
    const voice={source,gain,route,pan:v.pan,when,initial:v.position,rate:v.rate,sha256:v.sha256,loop:v.loop,duration:v.duration};
    voices.set(v.id,voice);return voice;
  }
  const position=voice=>{
    const local=voice.initial+Math.max(0,context.currentTime-voice.when)*Math.abs(voice.rate);
    return voice.loop?local%voice.duration:Math.min(local,voice.duration);
  };
  function sync(model,seconds){
    elapsed=seconds;
    if(!enabled||context.state==='closed')return;
    const time=playbackTime(model,seconds),now=context.currentTime;
    const desired=planVoices(model,time.time,lookAhead),wanted=new Set(desired.map(p=>p.v.id));
    const wrapped=lastClock!==null&&time.time<lastClock;
    lastClock=time.time;
    try{
      for(const id of [...voices.keys()])if(!wanted.has(id))silence(id);
      for(const plan of desired){
        const {v}=plan;
        let current=voices.get(v.id);
        if(current){
          let error=Math.abs(position(current)-v.position);
          if(v.loop)error=Math.min(error,Math.abs(v.duration-error));
          const drift=plan.delay?Math.abs(current.when-now-plan.delay):error/Math.max(1,Math.abs(v.rate));
          if(wrapped||current.pan!==v.pan||current.sha256!==v.sha256||current.rate!==v.rate||current.loop!==v.loop||drift>driftLimit){
            silence(v.id);current=null;
          }
        }
        current??=begin(model.resources[v.uri],plan,now);
        current.clipTime=v.clipTime;
      }
    }catch(e){stop();notify?.('录音播放失败 · '+e.message);}
  }
  function start(model,seconds){
    stop();elapsed=seconds;
    if(!model.animation.clips?.some(audioClip))return;
    try{
      context??=new AudioContext({latencyHint:'interactive'});enabled=true;
      if(context.state!=='running'){
        if(navigator.userActivation&&!navigator.userActivation.hasBeenActive)notify?.('浏览器等待手势播放录音，请点击播放');
        context.resume().catch(e=>{stop();notify?.(e.message);});
      }
      sync(model,seconds);
    }catch(e){stop();notify?.('无法启用录音播放 · '+e.message);}
  }
  function state(){
    const active=[...voices].filter(([,v])=>v.when<=context.currentTime);
    const playing=active.map(([id,v])=>({id,sha256:v.sha256,rate:v.rate,clipTime:v.clipTime,
      audioTime:v.rate<0?v.duration-position(v):position(v),gain:v.gain.gain.value,pan:v.pan}));
    return {enabled,context:context?.state??'idle',elapsed,voices:playing,scheduled:voices.size-playing.length};
  }
  function dispose(){
    stop();
    if(context&&context.state!=='closed')context.close().catch(e=>notify?.(e.message));
    context=null;
  }
  return {start,sync,stop,state,dispose};
}
