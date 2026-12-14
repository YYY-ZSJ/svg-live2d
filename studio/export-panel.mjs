import {exportCount,isSequence,isSpineExport} from './export-media.mjs';

const template=`<details id="mediaExport" data-keywords="spine 4.2 逐帧 保真 可编辑 骨架 png svg gif wav 音频">
  <summary>导出画面与动画</summary>
  <div class="export-title"><h2>导出动画</h2><button data-ex="back" aria-label="返回编辑">← 返回编辑</button></div>
  <fieldset data-ex="settings">
    <div class="mode-title">Spine 4.2 <span>ZIP</span></div>
    <div class="export-presets">
      <button data-format="spine-frames">
        <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="6" y="3" width="15" height="14" rx="2"/><path d="M3 7v12a2 2 0 0 0 2 2h12M6 14l5-5 3 3 2-2 5 5"/><circle cx="16" cy="7" r="1"/></svg>
        <b>逐帧保真</b><small>完整画面 · PNG</small>
      </button>
      <button data-format="spine-rig">
        <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="5" cy="17" r="2.5"/><circle cx="11" cy="6" r="2.5"/><circle cx="19" cy="15" r="2.5"/><path d="M6.2 14.8l3.6-6.6m2.9-.4 4.6 5.4M5 19.5V22m16-5 1 2"/></svg>
        <b>可编辑骨架</b><small>部件 · 关键帧</small>
      </button>
    </div>
    <p data-ex="spine" hidden></p>
    <label>输出格式<select data-ex="format">
      <optgroup label="Spine 4.2"><option value="spine-frames">Spine 4.2 · 逐帧保真（ZIP）</option><option value="spine-rig">Spine 4.2 · 可编辑骨架（ZIP）</option></optgroup>
      <optgroup label="画面与音频"><option value="png" selected>透明 PNG</option><option value="svg">静态姿态 SVG</option><option value="png-sequence">PNG 序列（ZIP）</option><option value="gif">动画 GIF</option><option value="wav">原声混音 WAV</option></optgroup>
    </select></label>
    <div class="coord" data-ex="size"><label>宽度 (px)<input type="number" min="1" data-ex="w"></label><label>高度 (px)<input type="number" min="1" data-ex="h"></label></div>
    <div data-ex="still"><label>姿态<select data-ex="origin"><option value="current">当前画面</option><option value="time">指定秒数</option></select></label><label>停帧秒数<input type="number" data-ex="time" step="any" min="0" value="0"></label></div>
    <div data-ex="sequence">
      <div class="coord"><label>起始 (s)<input type="number" data-ex="start" min="0" step="any" value="0"></label><label>结束 (s)<input type="number" data-ex="end" min="0" step="any"></label></div>
    </div>
    <div class="coord"><label>帧率 (fps)<input type="number" data-ex="fps" min="0" step="any" value="24"></label><label data-ex="rendererRow">光栅方式<select data-ex="renderer"></select></label></div>
    <label><input data-ex="endFrame" type="checkbox"> 额外保留区间终点帧</label>
  </fieldset>
  <div class="export-actions">
    <div data-ex="estimate" aria-live="polite"></div>
    <button data-ex="save">导出文件</button><button data-ex="preview">预览 PNG</button><button data-ex="cancel" hidden>取消</button>
    <progress data-ex="meter" hidden></progress><output data-ex="progress"></output>
    <p data-ex="import">解压 ZIP 后，在 Spine 选择「导入数据」，打开 <code>skeleton.json</code>。声音需另导出 WAV。</p>
  </div>
  <dialog aria-label="导出 PNG 预览" data-ex="proof"><img alt="实际导出画面" style="display:block;max-width:80vw;max-height:75vh"><button data-ex="close">关闭预览</button></dialog>
</details>`;

function connectShortcut(host,select){
  const open=document.getElementById('openExport'),inspector=host.closest('.inspector');
  const panel=host.querySelector('details'),back=host.querySelector('[data-ex="back"]');
  let lastScroll=0,firstOpen=true;
  function toggle(show){
    open.setAttribute('aria-expanded',String(show));
    if(show)lastScroll=inspector.scrollTop;
    inspector.classList.toggle('exporting',show);
    panel.open=show;
    if(show&&firstOpen&&!isSpineExport(host.querySelector('[data-ex="format"]').value))select('spine-frames');
    firstOpen=false;
    (show?back:open).focus({preventScroll:true});
    inspector.scrollTop=show?0:lastScroll;
  }
  open.onclick=()=>toggle(!inspector.classList.contains('exporting'));
  back.onclick=()=>toggle(false);
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&inspector.classList.contains('exporting')&&!document.querySelector('dialog[open]')){
      event.stopPropagation();toggle(false);
    }
  },true);
}

export function mountExportPanel({host,model,saveAs,notify,exportDisplayedMedia}) {
  host.classList.add('export-tool');
  host.innerHTML=template;
  const el=k=>host.querySelector('[data-ex="'+k+'"]'),number=k=>el(k).valueAsNumber;
  const presets=host.querySelectorAll('[data-format]');
  let previous,controller,proofUrl;
  if(document.body.dataset.live==='true')el('renderer').add(new Option('本机舞台合成','display'));
  el('renderer').add(new Option('浏览器分块','tiled'));
  const sequence=()=>isSequence(el('format').value);
  const range=()=>({start:number('start'),end:number('end'),fps:number('fps'),includeEnd:el('endFrame').checked});
  function estimate(){
    const out=el('estimate');
    out.hidden=!sequence();
    if(out.hidden)return;
    try{
      const settings=range(),n=exportCount(model().animation.duration,settings);
      const seconds=settings.end-settings.start+(settings.includeEnd?1/settings.fps:0);
      out.textContent=seconds.toFixed(2)+' 秒  ·  '+n+' 帧  ·  '+number('w')+' × '+number('h')+' px';
    }catch(error){out.textContent=error.message;}
  }
  function controls(){
    const format=el('format').value,audio=format==='wav',spine=isSpineExport(format);
    for(const b of presets)b.setAttribute('aria-pressed',String(format===b.dataset.format));
    el('spine').hidden=el('import').hidden=!spine;
    if(spine)el('spine').textContent=format==='spine-frames'?
      '逐帧保留透明度和遮挡效果。文件较大，无法单独编辑部件。':
      '可调整骨骼和网格。动态遮挡、眼睛和材质可能有差异，详见 manifest.json。';
    el('still').hidden=sequence()||audio;
    el('time').parentElement.hidden=el('origin').value!=='time';
    el('size').hidden=audio;
    el('sequence').hidden=!sequence()&&!audio;
    el('fps').parentElement.hidden=el('endFrame').parentElement.hidden=!sequence();
    el('rendererRow').hidden=audio||format==='svg';
    el('preview').hidden=format!=='png';
    estimate();
  }
  function select(format){
    el('format').value=format;
    if(!controller)el('progress').textContent='';
    controls();
  }
  for(const b of presets)b.onclick=()=>select(b.dataset.format);
  connectShortcut(host,select);
  el('format').onchange=()=>select(el('format').value);
  el('origin').onchange=controls;
  el('settings').oninput=estimate;
  function refresh(){
    const m=model(),key=[...m.view,m.animation.duration].join(' ');
    if(key!==previous){
      el('w').value=Math.round(m.view[2]);el('h').value=Math.round(m.view[3]);
      el('start').value=0;el('end').value=m.animation.duration;previous=key;
    }
    controls();
  }
  function busy(active){
    el('settings').disabled=el('save').disabled=el('preview').disabled=active;
    el('meter').hidden=el('cancel').hidden=!active||!sequence();
    el('meter').removeAttribute('value');
  }
  async function produce(preview){
    controller=new AbortController();busy(true);el('progress').textContent='';
    const format=el('format').value;
    try{
      const opts={format,width:number('w'),height:number('h'),signal:controller.signal};
      if(!['svg','wav'].includes(format))opts.rasterizer=el('renderer').value;
      if(format==='wav')Object.assign(opts,{start:number('start'),end:number('end')});
      else if(sequence())Object.assign(opts,range());
      else if(el('origin').value==='time')opts.time=number('time');
      const title=model().title,blob=await exportDisplayedMedia(opts,(i,n)=>{
        el('meter').max=n;el('meter').value=i;el('progress').textContent=i+' / '+n;
      });
      if(preview){
        proofUrl=URL.createObjectURL(blob);el('proof').querySelector('img').src=proofUrl;
        el('proof').showModal();return;
      }
      const suffix=isSpineExport(format)?'.'+format+'.zip':format==='png-sequence'?'.frames.zip':format==='svg'?'.pose.svg':'.'+format;
      saveAs(title+suffix,blob,blob.type);el('progress').textContent='已导出';
    }catch(error){notify(error.message);el('progress').textContent=error.message;}
    finally{controller=null;busy(false);}
  }
  el('save').onclick=()=>produce(false);el('preview').onclick=()=>produce(true);
  el('close').onclick=()=>el('proof').close();
  el('proof').addEventListener('close',()=>{URL.revokeObjectURL(proofUrl);proofUrl=null;el('proof').querySelector('img').removeAttribute('src');});
  el('cancel').onclick=()=>controller?.abort();refresh();return refresh;
}
