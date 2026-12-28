import {audioClip} from './performance-wav.mjs';
import {mixRate,mixSamples,pcmLevel} from './export-wave.mjs';

// Work on the summed stereo bus. A cancelled transient is not an audible cue.
export function peakColumns(samples,width,from=0,to=samples.length/2){
  const span=to-from;
  if(!Number.isInteger(width)||width<=0||!(span>0&&from>=0&&to<=samples.length/2))throw Error('波形范围无效');
  const peaks=Array.from({length:width},(_,x)=>({frame:Math.floor(from+x*span/width),value:0}));
  collect(samples,peaks,from,to,0);
  return peaks;
}

function collect(samples,peaks,from,to,offset){
  const scale=peaks.length/(to-from),last=Math.min(samples.length/2,to-offset);
  for(let i=Math.max(0,Math.ceil(from-offset));i<last;i++){
    const row=peaks[Math.min(peaks.length-1,Math.floor((i+offset-from)*scale))];
    const value=Math.max(Math.abs(pcmLevel(samples[2*i])),Math.abs(pcmLevel(samples[2*i+1])))/32768;
    if(value>row.value){row.value=value;row.frame=i+offset;}
  }
}

export function timelinePeaks(model,width,start,end){
  const count=Math.round((end-start)*mixRate);
  if(count<=0)throw Error('选区不足一个音频采样');
  const peaks=Array.from({length:width},(_,x)=>({frame:Math.floor(x*count/width),value:0}));
  const audible=model.animation.clips?.some(audioClip);
  const chunk=mixRate*10;
  for(let i=0;audible&&i<count;i+=chunk){
    const samples=mixSamples(model,{start:start+i/mixRate,end:Math.min(end,start+(i+chunk)/mixRate)});
    collect(samples,peaks,0,count,i);
  }
  return peaks.map(p=>({value:p.value,time:start+p.frame/mixRate}));
}

export function drawPeaks(canvas,peaks,color='#247674'){
  const ctx=canvas.getContext('2d'),{width,height}=canvas;
  ctx.clearRect(0,0,width,height);
  for(const [i,p] of peaks.entries()){
    const h=Math.min(1,p.value)*height;
    ctx.fillStyle=p.value>1?'#ed684e':color;
    ctx.fillRect(i,(height-h)/2,1,Math.max(1,h));
  }
}
