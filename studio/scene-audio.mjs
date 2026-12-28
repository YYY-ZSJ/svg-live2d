import {audioClip,resourceWav,stereoBalance} from './performance-wav.mjs';
import {mixRate,mixSamples} from './export-wave.mjs';
import {overlap} from './scene-sequence.mjs';
import {actorModel,actorTime,totalFrames} from './scene-model.mjs';

export const sceneSample=(frame,fps)=>Math.round(frame*mixRate/fps);
// One visible minute is about 22 MiB of stereo float samples. Longer timelines mix on zoom.
export const waveformSeconds=60;

// Keep the actor's clock absolute. One extra sample covers interpolation across the block edge.
const actorBlock=2*mixRate;
function actorAudio(model){
  const duration=model.animation.duration,frames=Math.round(duration*mixRate);
  if(!Number.isSafeInteger(frames)||frames<1)throw Error('角色声音超出采样精度');
  let first=0,samples;
  return {duration,rate:mixRate,channels:2,frames,sample(i,c){
    if(!samples||i<first||i>=first+samples.length/2){
      first=Math.floor(i/actorBlock)*actorBlock;
      samples=mixSamples(model,{fps:mixRate,frameRange:[first,Math.min(frames,first+actorBlock+1)]});
    }
    return samples[(i-first)*2+c];
  }};
}

function addSound(out,wav,cue,base,fps,first,blend){
  if(wav.channels>2)throw Error('请将多声道声音先缩混为单声道或双声道');
  const from=(base+cue.start)/fps,to=(base+cue.end)/fps;
  const begin=Math.max(0,sceneSample(base+cue.start,fps)-first),end=Math.min(out.length/2,sceneSample(base+cue.end,fps)-first);
  const gains=stereoBalance(cue.pan);
  for(let i=begin;i<end;i++){
    const t=(i+first)/mixRate,age=Math.max(0,t-from);
    // Subtracting a late entry point retains the absolute clock's rounding error.
    const pos=actorTime(cue,age,wav.duration,t);
    if(pos>=wav.duration)break;
    const at=pos*wav.rate,n=Math.min(wav.frames-1,Math.floor(at)),u=at-n;
    const next=n+1<wav.frames?n+1:cue.loop?0:n;
    const gain=cue.volume*(blend?blend(t):1)*Math.min(1,cue.fadeIn?age*fps/cue.fadeIn:1,cue.fadeOut?(to-t)*fps/cue.fadeOut:1);
    for(let ch=0;ch<2;ch++){
      const c=Math.min(ch,wav.channels-1),a=wav.sample(n,c),b=wav.sample(next,c);
      out[2*i+ch]+=gain*gains[ch]*(a+(b-a)*u);
    }
  }
}

// All offsets use absolute sample numbers. No rounding error is accumulated at cuts.
export function sceneMix(film,from=0,to=totalFrames(film)){
  const {fps}=film,first=sceneSample(from,fps),last=sceneSample(to,fps);
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||from>=to||to>totalFrames(film))throw Error('混音区间超出影片');
  if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||last<=first)throw Error('混音区间超出采样精度');
  const out=new Float32Array((last-first)*2),cache=new Map();
  function audio(cues,base,blend){
    for(const cue of cues)if(cue.volume&&base+cue.end>from&&base+cue.start<to){
      const src=film.sounds.find(s=>s.id===cue.sound);
      addSound(out,resourceWav(src),cue,base,fps,first,blend);
    }
  }
  audio(film.music,0);
  let end=0;
  for(const [index,shot] of film.shots.entries()){
    const enter=overlap(shot),leave=overlap(film.shots[index+1]);
    const base=end-enter;
    end=base+shot.frames;
    if(base>=to)break;
    if(end<=from)continue;
    const blend=enter||leave?t=>Math.max(0,Math.min(1,enter?(t*fps-base)/enter:1,leave?(end-t*fps)/leave:1)):null;
    audio(shot.audio,base,blend);
    for(const actor of shot.actors){
      if(!actor.volume||actor.start+base>=to||actor.end+base<=from)continue;
      const model=actorModel(film,actor);
      const {clips,layers}=model.animation;
      if(!layers?.some(l=>l.enabled&&!l.muted&&l.weight&&audioClip(clips?.find(c=>c.id===l.clip))))continue;
      const id=JSON.stringify([actor.model,actor.clip,actor.overlay&&layers.at(-1)]);
      if(!cache.has(id))cache.set(id,actorAudio(model));
      addSound(out,cache.get(id),actor,base,fps,first,blend);
    }
  }
  return out;
}

export function sceneClock(onFrame,onStop){
  let audio,source,raf,serial=0,buffer,previous;
  function stop(){
    serial++;
    cancelAnimationFrame(raf);source?.stop();source?.disconnect();source=null;onStop();
  }
  async function play(samples,fps,first,end,loop,muted,origin=0){
    stop();
    const run=serial;
    audio??=new AudioContext({latencyHint:'interactive'});
    await audio.resume();if(serial!==run)return;
    if(previous!==samples){
      buffer=audio.createBuffer(2,samples.length/2,mixRate);
      for(let c=0;c<2;c++){
        const dst=buffer.getChannelData(c);
        for(let i=0;i<dst.length;i++)dst[i]=samples[i*2+c];
      }
      previous=samples;
    }
    source=audio.createBufferSource();source.buffer=buffer;source.loop=loop;
    const offset=(first-origin)/fps;
    source.loopStart=offset;source.loopEnd=(end-origin)/fps;
    if(!muted)source.connect(audio.destination);
    const when=audio.currentTime;
    if(loop)source.start(when,offset);else source.start(when,offset,(end-first)/fps);
    function tick(){
      const count=Math.floor((audio.currentTime-when)*fps);
      if(!loop&&count>=end-first){stop();onFrame(end-1,true);return;}
      onFrame(first+count%(end-first));
      raf=requestAnimationFrame(tick);
    }
    tick();
  }
  return {play,stop,get playing(){return !!source;}};
}
