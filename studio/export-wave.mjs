import {resourceWav} from './performance-wav.mjs';
import {voicePosition} from './performance-audio.mjs';

const rate=48000,headerSize=44;
function stereoPcm(samples) {
  const bytes=new Uint8Array(headerSize+samples.length*2),data=new DataView(bytes.buffer);
  const put=(i,s)=>{for(let k=0;k<s.length;k++)bytes[i+k]=s.charCodeAt(k);};
  put(0,'RIFF');data.setUint32(4,bytes.length-8,true);put(8,'WAVEfmt ');data.setUint32(16,16,true);
  data.setUint16(20,1,true);data.setUint16(22,2,true);data.setUint32(24,rate,true);data.setUint32(28,rate*4,true);
  data.setUint16(32,4,true);data.setUint16(34,16,true);put(36,'data');data.setUint32(40,bytes.length-headerSize,true);
  for(let i=0;i<samples.length;i++)data.setInt16(headerSize+2*i,Math.min(32767,Math.max(-32768,Math.round(samples[i]*32768))),true);
  return bytes;
}

export function exportWave(model,{start=0,end=model.animation.duration}={}) {
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>model.animation.duration)throw Error('混音区间超出主轴');
  const frames=Math.round((end-start)*rate);
  if(!frames||headerSize+4*frames>=2**32)throw Error('导出时间不在 PCM WAV 容量范围内');
  const output=new Float32Array(frames*2),{animation}=model;
  for(const layer of animation.layers??[]){
    const clip=animation.clips?.find(c=>c.id===layer.clip);
    if(!layer.enabled||clip?.performance?.kind!=='wav-envelope'||layer.end<=start||layer.start>=end)continue;
    const wav=resourceWav(model.resources[clip.performance.uri]);
    if(wav.channels>2)throw Error('当前立体声文件导出支持单声道和双声道音源，请先指定多声道缩混');
    const first=Math.max(0,Math.ceil((layer.start-start)*rate)),last=Math.min(frames,Math.ceil((layer.end-start)*rate));
    for(let i=first;i<last;i++){
      const v=voicePosition(layer,clip,start+i/rate,animation.duration);
      if(!v||v.weight===0)continue;
      // In reversed playback offset zero addresses the last original sample.
      const at=Math.min(wav.frames-1,v.position*wav.rate),n=Math.floor(at),next=v.loop?(n+1)%wav.frames:Math.min(n+1,wav.frames-1);
      const pick=index=>layer.rate<0?wav.frames-1-index:index;
      const u=at-n;
      for(let ch=0;ch<2;ch++){
        const c=Math.min(ch,wav.channels-1),a=wav.sample(pick(n),c),b=wav.sample(pick(next),c);
        output[2*i+ch]+=(a+(b-a)*u)*v.weight;
      }
    }
  }
  return stereoPcm(output);
}
