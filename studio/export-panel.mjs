import {exportMedia} from './export-media.mjs';

export function mountExportPanel({host,model,saveAs,notify,exportPose}) {
  host.innerHTML='<details><summary>导出画面与动画</summary><label>输出格式<select data-ex="format"><option value="png">透明 PNG</option><option value="svg">静态姿态 SVG</option><option value="png-sequence">PNG 序列（ZIP）</option><option value="gif">动画 GIF</option><option value="wav">原声混音 WAV</option></select></label>'+
    '<div class="coord"><label>宽 px<input type="number" min="1" data-ex="w"></label><label>高 px<input type="number" min="1" data-ex="h"></label></div>'+
    '<div data-ex="still"><label>姿态<select data-ex="origin"><option value="current">当前画面</option><option value="time">指定秒数</option></select></label><label>停帧秒数<input type="number" data-ex="time" step="any" min="0" value="0"></label></div>'+
    '<div data-ex="sequence"><div class="coord"><label>起始 s<input type="number" data-ex="start" min="0" step="any" value="0"></label><label>结束 s<input type="number" data-ex="end" min="0" step="any"></label></div>'+
    '<label>每秒帧数<input type="number" data-ex="fps" step="any" value="24"></label><label><input data-ex="endFrame" type="checkbox"> 额外保留区间终点帧</label></div>'+
    '<button data-ex="save">导出文件</button> <button data-ex="cancel" hidden>取消</button><output data-ex="progress"></output></details>';
  const el=k=>host.querySelector('[data-ex="'+k+'"]');let previous,controller;
  const sequence=()=>['gif','png-sequence'].includes(el('format').value);
  function controls(){
    const audio=el('format').value==='wav';
    el('still').hidden=sequence()||audio;el('sequence').hidden=!sequence()&&!audio;el('time').parentElement.hidden=el('origin').value!=='time';
    el('w').parentElement.parentElement.hidden=audio;el('fps').parentElement.hidden=el('endFrame').parentElement.hidden=audio;
  }
  el('format').onchange=el('origin').onchange=controls;
  function refresh(){
    const m=model(),key=[...m.view,m.animation.duration].join(' ');
    if(key!==previous){el('w').value=Math.round(m.view[2]);el('h').value=Math.round(m.view[3]);el('end').value=m.animation.duration;previous=key;}
    controls();
  }
  el('save').onclick=async()=>{
    controller=new AbortController();el('save').disabled=true;el('cancel').hidden=!sequence();el('progress').textContent='';
    const format=el('format').value,number=id=>el(id).valueAsNumber;
    try{
      const opts={format,width:number('w'),height:number('h'),signal:controller.signal};
      if(format==='wav')Object.assign(opts,{start:number('start'),end:number('end')});
      else if(sequence())Object.assign(opts,{start:number('start'),end:number('end'),fps:number('fps'),includeEnd:el('endFrame').checked});
      else Object.assign(opts,el('origin').value==='time'?{time:number('time')}:exportPose?.()??{pose:model().pose});
      const title=model().title,blob=await exportMedia(model(),opts,(i,n)=>{el('progress').textContent=i+' / '+n;});
      const suffix=format==='png-sequence'?'.frames.zip':format==='svg'?'.pose.svg':'.'+format;
      saveAs(title+suffix,blob,blob.type);el('progress').textContent='已导出';
    }catch(error){notify(error.message);el('progress').textContent=error.message;}
    finally{controller=null;el('save').disabled=false;el('cancel').hidden=true;}
  };
  el('cancel').onclick=()=>controller?.abort();refresh();return refresh;
}
