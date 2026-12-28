import {sampleSize} from './export-raster.mjs';
import {stereoPcm} from './export-wave.mjs';
import {sceneMix} from './scene-audio.mjs';
import {sequenceZip} from './export-zip.mjs';
import {totalFrames} from './scene-model.mjs';
import {browserMovie} from './scene-webm.mjs';
import {checkBrowserZip,frameRows,sceneAudioRange,scenePackage} from './scene-package.mjs';

export function download(name,data){
  const a=document.createElement('a');
  const blob=data instanceof Blob?data:new Blob([JSON.stringify(data)],{type:'application/json'});
  a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
export function waveFile(film,start=0,end=totalFrames(film)){
  sceneAudioRange(film,start,end);
  return new Blob([stereoPcm(sceneMix(film,start,end))],{type:'audio/wav'});
}

export async function frameZip(film,start,end,stage,transparent,progress,samples=1){
  const {manifest,subtitles}=scenePackage(film,start,end,transparent,samples);
  checkBrowserZip(manifest);
  const zip=sequenceZip();
  manifest.frames=frameRows(film,start,start,end);
  for(const {name,frame} of manifest.frames){
    await zip.add(name,await stage.png(frame,transparent,false,samples));
    await progress(frame-start+1);
  }
  await zip.add('frames.json',new Blob([JSON.stringify(manifest)]));
  await zip.add('mix.wav',waveFile(film,start,end));
  for(const [name,text] of Object.entries(subtitles))await zip.add(name,new Blob([text]));
  return zip.finish();
}

// SVG decodes may finish as microtasks until the encoder's next one-second flush.
const renderSliceMs=16;

export function deliveryPanel(get){
  const el=id=>document.getElementById(id),dialog=el('delivery'),progress=el('progress'),message=el('exportStatus');
  const transparent=()=>el('preset').value!=='mp4'&&!el('keep').checked;
  const samples=()=>Number(el('samples').value);
  const cancel=el('cancelRender');
  const save=()=>download('film.scene.json',get().film);
  function describe(){
    const {film,range:[a,b]}=get(),ext=el('preset').value;
    el('keep').disabled=ext==='mp4';
    el('webm').hidden=ext!=='webm';
    el('exportRange').textContent=(b-a)+' 帧 · '+((b-a)/film.fps).toFixed(3)+' 秒';
    let error;
    try{sampleSize(film.width,film.height,samples());}catch(e){error=e.message;}
    let manifest,audioError,zipError,maxFrames;
    try{manifest=scenePackage(film,a,b,transparent(),samples()).manifest;}
    catch(e){audioError=e.message;}
    if(manifest){
      try{maxFrames=checkBrowserZip(manifest);}catch(e){zipError=e.message;}
    }
    el('still').disabled=!!error;
    el('webm').disabled=!!(error||audioError);
    el('wav').disabled=!!audioError;
    el('zip').disabled=!!(error||audioError||zipError);
    el('summary').textContent=error??audioError??zipError??('浏览器 ZIP 最多 '+maxFrames+' 帧，文件需小于 4 GiB。');
    const range=a===0&&b===totalFrames(film)?'':' --start '+a+' --end '+b;
    el('command').textContent='node studio/cli.mjs scene-render film.scene.json film.'+ext+range+
      (ext!=='mp4'&&el('keep').checked?' --keep-background':'')+(samples()>1?' --supersample '+samples():'');
  }
  function run(job){
    return async()=>{
      const state=get(),{range:[a,b]}=state;
      const controls=[...dialog.querySelectorAll('button,select,input')];
      const controller=new AbortController(),{signal}=controller;
      controls.forEach(n=>n.disabled=n!==cancel);
      cancel.hidden=false;
      cancel.onclick=()=>{controller.abort();cancel.disabled=true;message.textContent='正在停止…';};
      dialog.oncancel=e=>{e.preventDefault();cancel.click();};
      // Consecutive native dialog cancellations may become non-cancelable.
      function stopKey(e){
        if(e.key==='Escape'&&!e.isComposing&&dialog.open){e.preventDefault();cancel.click();}
      }
      document.addEventListener('keydown',stopKey);
      message.textContent='正在逐帧准备…';
      let lastYield=performance.now();
      async function report(n){
        signal.throwIfAborted();
        progress.value=n;
        message.textContent='已完成 '+n+' / '+(b-a)+' 帧';
        if(document.hidden||performance.now()-lastYield<renderSliceMs)return;
        await new Promise(resolve=>setTimeout(resolve,0));
        signal.throwIfAborted();lastYield=performance.now();
      }
      try{
        const [name,data]=await job(state,a,b,report);
        signal.throwIfAborted();
        download(name,data);
        message.textContent='文件已生成，请查看浏览器下载。';
        if(name==='film.webm'&&get().film===state.film){
          try{
            await state.setReview(data,{start:a,end:b,transparent:transparent()});
            message.textContent+=' 播放区可切换回看和实时绘制，背景选项须一致。';
          }catch(error){message.textContent+=' 回看未启用 · '+error.message;}
        }
      }catch(e){
        message.textContent=signal.aborted&&e===signal.reason?'已取消导出，未保存部分文件。':e.message;
      }
      finally{
        document.removeEventListener('keydown',stopKey);
        state.stage.releaseFrames();
        controls.forEach(n=>n.disabled=false);
        dialog.oncancel=cancel.onclick=null;cancel.hidden=progress.hidden=true;
        describe();state.redraw();
      }
    };
  }
  el('save').onclick=el('downloadProject').onclick=save;
  el('export').onclick=()=>{get().stop();message.textContent='';describe();dialog.showModal();};
  el('preset').onchange=el('keep').onchange=el('samples').onchange=describe;
  el('still').onclick=run(async({stage,frame})=>['frame-'+frame+'.png',await stage.png(frame,transparent(),false,samples())]);
  el('wav').onclick=run(({film},a,b)=>['mix.wav',waveFile(film,a,b)]);
  function sequence(name,encode){
    return run(async(state,a,b,report)=>{
      progress.max=b-a;progress.value=0;progress.hidden=false;
      return [name,await encode(state,a,b,report)];
    });
  }
  el('webm').onclick=sequence('film.webm',({film,stage},a,b,report)=>
    browserMovie(film,stage,a,b,transparent(),report,samples()));
  el('zip').onclick=sequence('frames.zip',({film,stage},a,b,report)=>
    frameZip(film,a,b,stage,transparent(),report,samples()));
}
