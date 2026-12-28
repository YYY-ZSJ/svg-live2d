import {audioClip,resourceWav,stereoBalance} from './performance-wav.mjs';
import {voicePosition} from './audio-schedule.mjs';

import {frameSlice,mixRate} from './export-frame-range.mjs';
export {mixRate};
const rate=mixRate,headerSize=44;
export const pcmLevel=value=>Math.round(value*32768);

function writeHeader(bytes,length){
  const data=new DataView(bytes.buffer);
  const put=(i,s)=>{for(let k=0;k<s.length;k++)bytes[i+k]=s.charCodeAt(k);};
  put(0,'RIFF');data.setUint32(4,length-8,true);put(8,'WAVEfmt ');data.setUint32(16,16,true);
  data.setUint16(20,1,true);data.setUint16(22,2,true);data.setUint32(24,rate,true);data.setUint32(28,rate*4,true);
  data.setUint16(32,4,true);data.setUint16(34,16,true);put(36,'data');data.setUint32(40,length-headerSize,true);
}

function pcm(samples,offset=0){
  const bytes=new Uint8Array(offset+samples.length*2),data=new DataView(bytes.buffer,offset);
  for(let i=0;i<samples.length;i++)data.setInt16(2*i,Math.min(32767,Math.max(-32768,pcmLevel(samples[i]))),true);
  return bytes;
}

export function stereoPcm(samples) {
  const bytes=pcm(samples,headerSize);
  writeHeader(bytes,bytes.length);
  return bytes;
}

function mixPlan(model,options={}) {
  const range=frameSlice(model.animation.duration,options),offset=range?.offset??0;
  const {start=0,end=model.animation.duration}=options;
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>model.animation.duration)throw Error('混音区间超出主轴');
  const frames=range?.ticks??Math.round((end-start)*rate);
  if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(offset+frames)||!frames||headerSize+4*frames>=2**32)throw Error('导出时间不在 PCM WAV 容量范围内');
  const voices=[],{animation}=model;
  // Decimal seconds such as .07 can land just above a whole sample after scaling.
  const atOrAfter=t=>Math.ceil(((t-start)-4*Number.EPSILON*Math.max(1,t,start))*rate);
  for(const layer of animation.layers??[]){
    const clip=animation.clips?.find(c=>c.id===layer.clip);
    if(!layer.enabled||layer.muted||!audioClip(clip)||layer.end<=start||layer.start>=end)continue;
    const wav=resourceWav(model.resources[clip.performance.uri]),balance=stereoBalance(layer.pan);
    if(wav.channels>2)throw Error('当前立体声文件导出支持单声道和双声道音源，请先指定多声道缩混');
    const first=Math.max(0,atOrAfter(layer.start)-offset),last=Math.min(frames,atOrAfter(layer.end)-offset);
    if(first<last&&layer.weight!==0&&layer.volume!==0)voices.push({layer,clip,wav,balance,first,last});
  }
  return {start,offset,frames,duration:animation.duration,voices};
}

function mixRange({start,offset,duration,voices},from,to){
  const output=new Float32Array((to-from)*2);
  for(const {layer,clip,wav,balance,first,last} of voices){
    const stop=Math.min(last,to);
    // Evaluate the original absolute index even at a cut or a reversed loop.
    for(let i=Math.max(first,from);i<stop;i++){
      const v=voicePosition(layer,clip,Math.max(layer.start,start+(offset+i)/rate),duration);
      if(!v||v.weight===0)continue;
      // In reversed playback offset zero addresses the last original sample.
      const at=Math.min(wav.frames-1,v.position*wav.rate),n=Math.floor(at),next=v.loop?(n+1)%wav.frames:Math.min(n+1,wav.frames-1);
      const pick=index=>layer.rate<0?wav.frames-1-index:index;
      const u=at-n;
      for(let ch=0;ch<2;ch++){
        const c=Math.min(ch,wav.channels-1),a=wav.sample(pick(n),c),b=wav.sample(pick(next),c);
        output[2*(i-from)+ch]+=(a+(b-a)*u)*v.weight*balance[ch];
      }
    }
  }
  return output;
}

export function mixSamples(model,options) {
  const plan=mixPlan(model,options);
  return mixRange(plan,0,plan.frames);
}

// The CLI receives one header, then bounded PCM chunks. A silent track is
// represented by the header alone and its exact zero-fill length.
export function* waveBlocks(model,options,blockFrames=2*rate){
  if(!Number.isSafeInteger(blockFrames)||blockFrames<1)throw Error('混音分块长度需要正整数');
  const plan=mixPlan(model,options),{frames,voices}=plan;
  const bytes=headerSize+4*frames,header=new Uint8Array(headerSize);
  writeHeader(header,bytes);
  yield {info:{frames,rate,bytes,header:[...header],silent:!voices.length}};
  if(!voices.length)return;
  for(let i=0;i<frames;i+=blockFrames){
    yield {pcm:pcm(mixRange(plan,i,Math.min(i+blockFrames,frames)))};
  }
}

export function exportWave(model,options){
  return stereoPcm(mixSamples(model,options));
}
