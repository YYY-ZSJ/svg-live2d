export function sequenceControls(host,sequence,choices,notify){
  const panel=document.createElement('details');
  panel.innerHTML=`<summary>排列序列帧</summary>
    <label>播放顺序<input data-frames placeholder="选项名，逗号分隔"></label>
    <button data-all>按选项顺序排列</button><label>播放帧率<input data-fps type="number" min=".01" step="any" value="12"></label>
    <label>起始帧（从零计）<input data-start type="number" min="0" step="1" value="0"></label>
    <label>播放模式<select data-mode><option value="loop">循环</option><option value="once">一次</option><option value="pingpong">往返</option></select></label>
    <label><input data-reverse type="checkbox">从末帧反向</label>
    <button data-apply>使用此序列</button><button data-clear>取消序列</button>
    <small>点击「保存附件插槽」后写入工程。播放顺序填选项名，可以重复。带逗号的名称请用 JSON。</small>`;
  host.insertBefore(panel,sequence.parentElement);
  const el=name=>panel.querySelector('[data-'+name+']');
  function fill(data){
    el('frames').value=(data?.frames??[]).join(', ');el('fps').value=data?.fps??12;
    el('start').value=data?.index??0;el('mode').value=data?.mode??'loop';el('reverse').checked=!!data?.reverse;
  }
  el('all').onclick=()=>{el('frames').value=choices().join(', ');};
  el('apply').onclick=()=>{
    const frames=el('frames').value.split(/[,，]/).map(v=>v.trim()).filter(Boolean);
    if(!frames.length||frames.some(f=>!choices().includes(f)))return notify('请填写存在的选项名');
    sequence.value=JSON.stringify({frames,fps:el('fps').valueAsNumber,index:el('start').valueAsNumber,
      mode:el('mode').value,reverse:el('reverse').checked});
    notify('序列已就绪，保存附件插槽后生效');
  };
  el('clear').onclick=()=>{sequence.value='';fill();};
  sequence.onchange=()=>{try{fill(sequence.value.trim()?JSON.parse(sequence.value):null);}catch(e){notify(e.message);}};
  return fill;
}
