import {openExportFrame,pngBlob,exportSize} from './export-frame.mjs';
import {frameSlice} from './export-frame-range.mjs';
import {resourceDigest} from './resource-digest.mjs';
import {sampleSize,areaReducer} from './export-raster.mjs';
import {animatedGif} from './export-gif.mjs';
import {sequenceZip} from './export-zip.mjs';
import {exportWave,mixRate,waveBlocks} from './export-wave.mjs';
import {addSpineFiles,frameFiles} from './spine-package.mjs';
import {exportStudioAtlas} from './export-atlas.mjs';
import {exportSpineRig} from './spine-rig.mjs';

export const isSpineExport=format=>format==='spine-frames'||format==='spine-rig';
export const canSupersample=format=>['png','png-sequence','gif','spine-frames'].includes(format);
export const isSequence=format=>format==='png-sequence'||format==='gif'||isSpineExport(format);

function frameCount(duration,options={}) {
  const range=frameSlice(duration,options);
  if(range)return range.count;
  const {start=0,end=duration,fps=24,includeEnd=false}=options;
  if(![duration,start,end,fps].every(Number.isFinite)||start<0||end>duration||end<=start||fps<=0||typeof includeEnd!=='boolean')throw Error('时间区间或帧率无效');
  // Subtracting two timestamps can put an exact frame boundary on either
  // side of an integer. Test the nearest sample using the renderer's clock.
  const nearest=Math.round((end-start)*fps);
  const samples=nearest+(start+nearest/fps<end?1:0);
  const count=samples+(includeEnd?1:0);
  if(!Number.isSafeInteger(count)||count<1)throw Error('导出帧数必须为安全的正整数');
  if(samples>1&&(start+1/fps<=start||start+(samples-1)/fps>=end))
    throw Error('主轴时钟无法区分相邻帧，请缩短起始时间或调整 fps');
  return count;
}

export function exportCount(duration,options) {
  const count=frameCount(duration,options);
  if(count>65534)throw Error('请选择共 1–65534 帧的导出区间');
  return count;
}

export function exportSamples(duration,options={}) {
  const count=exportCount(duration,options),{start=0,end=duration,fps=24,includeEnd=false}=options;
  if(options.frameRange)return Array.from({length:count},(_,i)=>(options.frameRange[0]+i)/fps);
  return Array.from({length:count},(_,i)=>includeEnd&&i===count-1?end:start+i/fps);
}

// Streaming MP4 has no ZIP directory. Generate times on demand, checking the
// actual PCM clock can represent each frame including its partial last tick.
export function movieClock(duration,options={}){
  const {start=0,end=duration,fps=24}=options;
  if(options.includeEnd||options.time!=null||options.pose!=null)
    throw Error('MP4 使用半开时间区间，每个画面按指定帧率展示');
  const range=frameSlice(duration,options);
  const count=range?.count??frameCount(duration,options),ticks=range?.ticks??Math.round((end-start)*mixRate);
  const lastTick=range?Math.round((range.first+count-1)/fps*mixRate)-range.offset:Math.round((count-1)*mixRate/fps);
  if(!Number.isSafeInteger(ticks)||fps>mixRate||ticks<=lastTick)
    throw Error('MP4 帧率或尾帧超出 48000 Hz 时钟精度，请调整 fps、start 或 end');
  return {...range,count,fps,start:range?.start??start,ticks,rate:mixRate};
}

export async function writeMovie(frame,clock,samples,reduce,direct,send,signal){
  const {count,start,fps}=clock;
  const accept=await send({info:{...clock,width:frame.width/samples,height:frame.height/samples}});
  // A custom frame need only supply pixels(). Only the recipient can opt in
  // to repeat packets and every authored time must still run its solvers.
  const vector=typeof frame.xml==='function'&&typeof frame.rasterize==='function'&&typeof frame.canRepeat==='function';
  const directSvg=vector&&direct&&samples===1;
  const reuse=vector&&accept?.repeat===true&&frame.canRepeat()===true;
  const cache=accept?.cache===true;
  if(cache&&!reuse)throw Error('此画面含动态或未知来源的图像，无法安全复用帧，请移除 --frame-cache');
  const encoder=cache&&new TextEncoder();
  let previous;
  for(let i=0;i<count;i++){
    if(signal?.aborted)throw Error('导出已取消');
    const time=clock.first===undefined?start+i/fps:(clock.first+i)/fps;
    const svg=directSvg||reuse?frame.xml(time):null;
    if(reuse&&i&&svg===previous){
      await send({repeat:true});
      continue;
    }
    if(reuse)previous=svg;
    if(cache){
      const cacheKey=await resourceDigest(encoder.encode(svg));
      if(await send({cacheKey})===true)continue;
    }
    if(directSvg)await send({image:svg});
    else{
      const pixels=reuse?await frame.rasterize(svg):await frame.pixels(time);
      await send({png:await pngBlob(reduce(pixels))});
    }
  }
}

export async function exportMedia(model,options={},progress=()=>{},displayedFrame,displayPng,stream,visualStage) {
  const {signal,...settings}=options;options={...structuredClone(settings),signal};
  const format=options.format??'png',sequence=isSequence(format);
  if(options.frameRange!==undefined&&!['png-sequence','gif','spine-frames','wav'].includes(format))
    throw Error('frameRange 只用于动画序列或 WAV');
  if(stream&&!['png-sequence','wav'].includes(format))throw Error('成片管道仅支持 PNG 帧序列和 WAV');
  if(options.rasterizer!=null&&(!['canvas','tiled','display'].includes(options.rasterizer)||(!sequence&&format!=='png')))throw Error('仅栅格画面可选择光栅方式');
  if(options.supersample!=null&&!canSupersample(format))throw Error('超采样适用于 PNG、帧序列、GIF 和逐帧动画包');
  if(format==='studio-atlas')return exportStudioAtlas(model,options,progress);
  if(options.scales!=null)throw Error('只有 Studio 图集可以指定多档倍率');
  const rasterizer=options.rasterizer??(displayPng?'display':'tiled');
  if(rasterizer==='display'&&!displayPng)throw Error('舞台合成需要本机 Studio 服务或 export-media 命令');
  if((options.atlasSize!=null||options.pma)&&format!=='spine-rig'||options.pma&&!options.atlasSize)throw Error('图集仅适用于骨架包，预乘透明度需要指定页边长');
  if(format==='wav'){
    if(options.time!=null||options.pose!=null)throw Error('WAV 混音使用主轴起止时间');
    if(!stream)return new Blob([exportWave(model,options)],{type:'audio/wav'});
    for(const part of waveBlocks(model,options)){
      if(signal?.aborted)throw Error('导出已取消');
      await stream(part);
    }
    return;
  }
  if(!sequence&&!['png','svg'].includes(format))throw Error('未知导出格式 '+format);
  if(options.time!=null&&options.pose!=null)throw Error('请指定时间或手动参数姿态其中之一');
  if(sequence&&(options.time!=null||options.pose!=null))throw Error('动画导出使用时间区间');
  const {duration}=model.animation,fps=options.fps??24;
  const clock=stream?movieClock(duration,options):null;
  const times=sequence&&!stream?exportSamples(duration,options):null;
  if(format==='spine-frames'&&times.length>65532)throw Error('Spine 帧数超出 ZIP 上限，请分段输出');
  if(format==='gif'&&(fps>50||options.loop!==undefined&&typeof options.loop!=='boolean'))throw Error('GIF 帧率上限为 50；循环设置为布尔值');
  const revision=model.revision,frozen=structuredClone({source:model.source,view:model.view,pose:model.pose,rig:model.rig,animation:model.animation,resources:model.resources});
  const currentFrame=!sequence&&options.time==null&&options.pose==null?structuredClone(displayedFrame):undefined;
  const clipView=options.view!=null&&!visualStage&&format!=='spine-rig';
  const settingsForFrame={...options,format,rasterizer,clipView},stage=rasterizer==='display'?displayPng:undefined;
  const samples=options.supersample??1;
  if(samples!==1){
    const size=exportSize(frozen,options);
    Object.assign(settingsForFrame,sampleSize(size.width,size.height,samples),{
      readPixels:true,decodeBitmap:Boolean(stream&&stage)});
  }
  const native=await openExportFrame(frozen,settingsForFrame,currentFrame,stage);
  try{
    const frame=visualStage?visualStage(native,frozen):native;
    if(format==='svg')return new Blob([frame.xml(options.time,options.pose)],{type:'image/svg+xml;charset=utf-8'});
    const width=frame.width/samples,height=frame.height/samples;
    const reduce=areaReducer(width,height,samples);
    if(stream)return await writeMovie(frame,clock,samples,reduce,stage,stream,signal);
    if(format==='png')return await pngBlob(reduce(await frame.pixels(options.time,options.pose)));
    const {view}=frame,zip=format==='gif'?null:sequenceZip();
    const loop=options.loop??frozen.animation.loop??true;
    const spine=isSpineExport(format),start=times[0];
    const stop=options.includeEnd?times.at(-1)+1/fps:frameSlice(duration,options)?.end??options.end??duration;
    const frames=zip?times.map((t,i)=>({time:spine?t-start:t,duration:(times[i+1]??stop)-t})):null;
    const manifest={width,height,view,fps,includeEnd:options.includeEnd??false,revision,frames};
    if(samples>1)manifest.supersample=samples;
    if(spine)Object.assign(manifest,{source:'studio',start,loop});
    if(format==='spine-rig')return await exportSpineRig(frozen,frame,settingsForFrame,stage,manifest,zip,progress);
    const gif=zip?null:animatedGif(width,height,loop);
    const gifOrigin=options.frameRange?0:start;
    for(const [i,t] of times.entries()){
      if(options.signal?.aborted)throw Error('导出已取消');
      const canvas=reduce(await frame.pixels(t));
      if(zip){
        const id='frame-'+String(i+1).padStart(6,'0');
        frames[i].name=spine?id:id+'.png';
        await zip.add((spine?'images/':'')+id+'.png',await pngBlob(canvas));
      }else {
        const next=times[i+1]??stop,delay=Math.round((next-gifOrigin)*100)-Math.round((t-gifOrigin)*100);
        gif.add(canvas.getContext('2d').getImageData(0,0,width,height).data,delay);
      }
      progress(i+1,times.length);
    }
    if(gif)return gif.finish();
    if(spine)await addSpineFiles(zip,frameFiles(manifest));
    else await zip.add('frames.json',new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'}));
    return zip.finish();
  }finally{native.close();}
}
