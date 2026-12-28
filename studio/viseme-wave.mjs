import {drawPeaks} from './audio-peaks.mjs';
import {audioClip,resourceWav} from './performance-wav.mjs';
import {mouthFrame,mouthTimes} from './viseme-bake.mjs';
import {mouthChannels} from './viseme-cues.mjs';

export const mouthColors=['#0b756e','#b85516','#5256bd','#a03d72'];

function channelPeaks(wav,width,start,end){
  const scale=(end-start)*wav.rate/width;
  return Array.from({length:width},(_,i)=>{
    const from=Math.floor(start*wav.rate+i*scale),to=Math.min(wav.frames,Math.ceil(start*wav.rate+(i+1)*scale));
    let value=0;
    for(let j=from;j<to;j++)for(let k=0;k<wav.channels;k++)value=Math.max(value,Math.abs(wav.sample(j,k)));
    return {value};
  });
}

function curves(ctx,width,frame){
  const data=Array.from({length:width+1},(_,x)=>frame(x/width));
  for(const [i,k] of mouthChannels.entries()){
    ctx.beginPath();ctx.strokeStyle=mouthColors[i];ctx.lineWidth=3;
    data.forEach((values,x)=>ctx.lineTo(x,180-66*Math.max(0,Math.min(1,values[k]))));
    ctx.stroke();
  }
}

export function mouthWave(field,{choose,move,notify}){
  const canvas=field('wave'),ctx=canvas.getContext('2d'),width=canvas.width;
  const base=document.createElement('canvas'),bg=base.getContext('2d');
  base.width=width;base.height=canvas.height;
  let model,clip,binding,wav,times=[],start=0,end=0,time=0,drag=null;
  const xAt=t=>width*(t-start)/(end-start);
  function paint(){
    bg.clearRect(0,0,width,base.height);
    if(wav){
      const bars=document.createElement('canvas');bars.width=width;bars.height=84;
      drawPeaks(bars,channelPeaks(wav,width,start,end),'#49849a');
      bg.drawImage(bars,0,9);
    }
    bg.fillStyle='#b8d2d5';bg.fillRect(0,102,width,2);
    for(const at of times)if(at>=start&&at<=end){
      const x=xAt(at);bg.fillStyle='#52728d40';bg.fillRect(x-1,0,2,190);
      bg.fillStyle='#476176';bg.fillRect(x-3,96,6,12);
    }
    curves(bg,width,t=>mouthFrame(model,clip,binding,Math.min(clip.duration,start+t*(end-start))));
    field('bounds').textContent=start.toFixed(3)+' – '+end.toFixed(3)+' 秒 · '+(wav?wav.rate+' Hz':'无原声');
    field('scroll').max=clip.duration-(end-start);
    field('scroll').value=start;
  }
  function cursor(at,follow=true){
    if(follow&&(at<start||at>end))windowAt(at-(end-start)/2);
    ctx.clearRect(0,0,width,canvas.height);ctx.drawImage(base,0,0);
    if(at<start||at>end)return;
    const x=Math.max(2,Math.min(width-2,xAt(at)));
    ctx.fillStyle='#d74516';ctx.fillRect(x-2,0,4,canvas.height);
    ctx.beginPath();ctx.moveTo(x-9,0);ctx.lineTo(x,13);ctx.lineTo(x+9,0);ctx.fill();
  }
  function windowAt(left){
    const d=clip.duration,span=d/Number(field('zoom').value);
    start=Math.min(d-span,Math.max(left,0));end=Math.min(d,start+span);
    field('scroll').hidden=span===d;paint();
  }
  function load(m,c,channels,at){
    model=m;binding=channels;clip=c;times=mouthTimes(c,channels);
    wav=audioClip(c)?resourceWav(m.resources[c.performance.uri]):null;
    time=at;windowAt(at-c.duration/Number(field('zoom').value)/2);cursor(at);
    return times;
  }
  function pick(e){
    const r=canvas.getBoundingClientRect(),x=Math.max(0,Math.min(r.width,e.clientX-r.left));
    const raw=start+x*(end-start)/r.width,unit=wav?.rate??10000;
    const nearest=times.reduce((p,t)=>Math.abs(raw-t)<Math.abs(raw-p)?t:p,Infinity);
    if(!e.altKey&&nearest>=start&&nearest<=end&&Math.abs(raw-nearest)*r.width<=6*(end-start))return nearest;
    return Math.min(clip.duration,Math.round(raw*unit)/unit);
  }
  function pointer(e,finish){
    const at=pick(e);
    if(drag.retime){
      cursor(at,false);
      if(finish)move(drag.time,at).catch(err=>{cursor(time);notify(err.message);});
    }else choose(at,!finish);
  }
  canvas.onpointerdown=e=>{
    if(e.button||drag||!clip)return;
    canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,retime:e.shiftKey,time};
    pointer(e,false);
  };
  canvas.onpointermove=e=>{if(drag?.id===e.pointerId)pointer(e,false);};
  canvas.onpointerup=e=>{if(drag?.id===e.pointerId){pointer(e,true);drag=null;}};
  canvas.onlostpointercapture=()=>{if(drag){choose(drag.time);drag=null;}};
  field('zoom').onchange=()=>{if(clip){windowAt(time-clip.duration/Number(field('zoom').value)/2);cursor(time);}};
  field('scroll').oninput=e=>{windowAt(e.target.valueAsNumber);cursor(time,false);};
  return {load,cursor,select(at){time=at;cursor(at);}};
}
