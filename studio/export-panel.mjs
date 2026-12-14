import {isSequence,isSpineExport} from './export-media.mjs';

export function mountExportPanel({host,model,saveAs,notify,exportDisplayedMedia}) {
  host.innerHTML='<details><summary>导出画面与动画</summary><label>输出格式<select data-ex="format"><option value="png">透明 PNG</option><option value="svg">静态姿态 SVG</option><option value="png-sequence">PNG 序列（ZIP）</option><option value="gif">动画 GIF</option><option value="wav">原声混音 WAV</option>'+
    '<option value="spine-frames">Spine 4.2 · 逐帧保真（ZIP）</option><option value="spine-rig">Spine 4.2 · 可编辑骨架（ZIP）</option></select></label>'+
    '<p data-ex="spine" hidden></p>'+
    '<div class="coord"><label>宽 px<input type="number" min="1" data-ex="w"></label><label>高 px<input type="number" min="1" data-ex="h"></label></div>'+
    '<div data-ex="still"><label>姿态<select data-ex="origin"><option value="current">当前画面</option><option value="time">指定秒数</option></select></label><label>停帧秒数<input type="number" data-ex="time" step="any" min="0" value="0"></label></div>'+
    '<div data-ex="sequence"><div class="coord"><label>起始 s<input type="number" data-ex="start" min="0" step="any" value="0"></label><label>结束 s<input type="number" data-ex="end" min="0" step="any"></label></div>'+
    '<label>每秒帧数<input type="number" data-ex="fps" step="any" value="24"></label><label><input data-ex="endFrame" type="checkbox"> 额外保留区间终点帧</label></div>'+
    '<label data-ex="rendererRow">光栅方式<select data-ex="renderer"></select></label>'+
    '<button data-ex="save">导出文件</button> <button data-ex="preview">预览 PNG</button> <button data-ex="cancel" hidden>取消</button><output data-ex="progress"></output>'+
    '<dialog aria-label="导出 PNG 预览" data-ex="proof"><img alt="实际导出画面" style="display:block;max-width:80vw;max-height:75vh"><button data-ex="close">关闭预览</button></dialog></details>';
  const el=k=>host.querySelector('[data-ex="'+k+'"]');let previous,controller,proofUrl;
  if(document.body.dataset.live==='true')el('renderer').add(new Option('本机舞台合成','display'));
  el('renderer').add(new Option('浏览器分块','tiled'));
  const sequence=()=>isSequence(el('format').value);
  function controls(){
    const format=el('format').value,audio=format==='wav';
    el('spine').hidden=!isSpineExport(format);
    if(isSpineExport(format))el('spine').textContent=(format==='spine-frames'?
      '逐帧保存完整 PNG 和透明通道，文件较大，不能单独编辑部件。':
      '分层贴图和骨骼关键帧可编辑。动态遮挡、眼睛和材质可能有差异，详见 manifest.json。')+
      '解压后在 Spine 导入 skeleton.json。声音需另导出 WAV。';
    el('still').hidden=sequence()||audio;el('sequence').hidden=!sequence()&&!audio;el('time').parentElement.hidden=el('origin').value!=='time';
    el('w').parentElement.parentElement.hidden=audio;el('fps').parentElement.hidden=el('endFrame').parentElement.hidden=audio;
    el('rendererRow').hidden=audio||el('format').value==='svg';
    el('preview').hidden=el('format').value!=='png';
  }
  el('format').onchange=el('origin').onchange=controls;
  function refresh(){
    const m=model(),key=[...m.view,m.animation.duration].join(' ');
    if(key!==previous){el('w').value=Math.round(m.view[2]);el('h').value=Math.round(m.view[3]);el('end').value=m.animation.duration;previous=key;}
    controls();
  }
  async function produce(preview){
    controller=new AbortController();el('save').disabled=el('preview').disabled=true;el('cancel').hidden=!sequence();el('progress').textContent='';
    const format=el('format').value,number=id=>el(id).valueAsNumber;
    try{
      const opts={format,width:number('w'),height:number('h'),signal:controller.signal};
      if(!['svg','wav'].includes(format))opts.rasterizer=el('renderer').value;
      if(format==='wav')Object.assign(opts,{start:number('start'),end:number('end')});
      else if(sequence())Object.assign(opts,{start:number('start'),end:number('end'),fps:number('fps'),includeEnd:el('endFrame').checked});
      else if(el('origin').value==='time')opts.time=number('time');
      const title=model().title,blob=await exportDisplayedMedia(opts,(i,n)=>{el('progress').textContent=i+' / '+n;});
      if(preview){
        proofUrl=URL.createObjectURL(blob);el('proof').querySelector('img').src=proofUrl;
        el('proof').showModal();return;
      }
      const suffix=isSpineExport(format)?'.'+format+'.zip':format==='png-sequence'?'.frames.zip':format==='svg'?'.pose.svg':'.'+format;
      saveAs(title+suffix,blob,blob.type);el('progress').textContent='已导出';
    }catch(error){notify(error.message);el('progress').textContent=error.message;}
    finally{controller=null;el('save').disabled=el('preview').disabled=false;el('cancel').hidden=true;}
  }
  el('save').onclick=()=>produce(false);el('preview').onclick=()=>produce(true);
  el('close').onclick=()=>el('proof').close();
  el('proof').addEventListener('close',()=>{URL.revokeObjectURL(proofUrl);proofUrl=null;el('proof').querySelector('img').removeAttribute('src');});
  el('cancel').onclick=()=>controller?.abort();refresh();return refresh;
}
