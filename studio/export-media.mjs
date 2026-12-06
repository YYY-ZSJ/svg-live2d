import {openExportFrame,pngBlob} from './export-frame.mjs';
import {animatedGif} from './export-gif.mjs';
import {sequenceZip} from './export-zip.mjs';
import {exportWave} from './export-wave.mjs';

export function exportSamples(duration,{start=0,end=duration,fps=24,includeEnd=false}={}) {
  if(![start,end,fps].every(Number.isFinite)||start<0||end>duration||end<=start||fps<=0||typeof includeEnd!=='boolean')throw Error('时间区间或帧率无效');
  const raw=(end-start)*fps,count=Math.ceil(raw-8*Number.EPSILON*Math.max(1,raw))+(includeEnd?1:0);
  if(count<1||count>65534)throw Error('请选择共 1–65534 帧的导出区间');
  return Array.from({length:count},(_,i)=>includeEnd&&i===count-1?end:start+i/fps);
}

export async function exportMedia(model,options={},progress=()=>{},displayedFrame,displayPng) {
  const {signal,...settings}=options;options={...structuredClone(settings),signal};
  const format=options.format??'png',sequence=format==='png-sequence'||format==='gif';
  if(options.rasterizer!=null&&(!['canvas','tiled','display'].includes(options.rasterizer)||(!sequence&&format!=='png')))throw Error('仅栅格画面可选择光栅方式');
  const rasterizer=options.rasterizer??(displayPng?'display':'tiled');
  if(rasterizer==='display'&&!displayPng)throw Error('舞台合成需要本机 Studio 服务或 export-media 命令');
  if(format==='wav'){
    if(options.time!=null||options.pose!=null)throw Error('WAV 混音使用主轴起止时间');
    return new Blob([exportWave(model,options)],{type:'audio/wav'});
  }
  if(!sequence&&!['png','svg'].includes(format))throw Error('未知导出格式 '+format);
  if(options.time!=null&&options.pose!=null)throw Error('请指定时间或手动参数姿态其中之一');
  if(sequence&&(options.time!=null||options.pose!=null))throw Error('动画导出使用时间区间');
  const {duration}=model.animation,fps=options.fps??24,times=sequence?exportSamples(duration,options):null;
  if(format==='gif'&&(fps>50||options.loop!==undefined&&typeof options.loop!=='boolean'))throw Error('GIF 帧率上限为 50；循环设置为布尔值');
  const revision=model.revision,frozen=structuredClone({source:model.source,view:model.view,pose:model.pose,rig:model.rig,animation:model.animation,resources:model.resources});
  const currentFrame=!sequence&&options.time==null&&options.pose==null?structuredClone(displayedFrame):undefined;
  const frame=await openExportFrame(frozen,{...options,format,rasterizer},currentFrame,rasterizer==='display'?displayPng:undefined);
  try{
    if(format==='svg')return new Blob([frame.xml(options.time,options.pose)],{type:'image/svg+xml;charset=utf-8'});
    if(format==='png')return await pngBlob(await frame.pixels(options.time,options.pose));
    const {width,height,view}=frame,zip=format==='png-sequence'?sequenceZip():null;
    const gif=zip?null:animatedGif(width,height,options.loop??frozen.animation.loop??true),frames=[];
    for(const [i,t] of times.entries()){
      if(options.signal?.aborted)throw Error('导出已取消');
      const canvas=await frame.pixels(t),next=times[i+1]??(options.includeEnd?t+1/fps:options.end??duration);
      if(zip){
        const name='frame-'+String(i+1).padStart(6,'0')+'.png';await zip.add(name,await pngBlob(canvas));frames.push({name,time:t,duration:next-t});
      }else {
        const first=times[0],delay=Math.round((next-first)*100)-Math.round((t-first)*100);
        gif.add(canvas.getContext('2d').getImageData(0,0,width,height).data,delay);
      }
      progress(i+1,times.length);
    }
    if(zip){
      const manifest={width,height,view,fps,includeEnd:options.includeEnd??false,revision,frames};
      await zip.add('frames.json',new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'}));return zip.finish();
    }
    return gif.finish();
  }finally{frame.close();}
}
