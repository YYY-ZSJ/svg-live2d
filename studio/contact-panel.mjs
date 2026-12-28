import {motionParents} from './contact-pin.mjs';
import {traceContact,pinInterval} from './contact-trace.mjs';
import {withPathGuides} from './capture-dom.mjs';
import {drawContact,pointPicker} from './contact-overlay.mjs';

const sample=(m,opts)=>withPathGuides(m,guides=>traceContact(m,opts,guides));
const fmt=x=>x.toFixed(3);
const epsilon=1e-5;

export function mountContact(host,context,readOptions,setLocal){
  const {model,pause,seek,exportPose,observe,preview,dispatch,svg,notify}=context;
  host.innerHTML=`<details data-contact><summary>接触轨迹与滑脚校正</summary>
    <fieldset class="rig-controls">
      <button data-pick-point>在画面上取接触点</button>
      <label>补偿骨<select name="move"></select></label>
      <label>固定参照<select name="reference"></select></label>
      <div class="coord"><label>世界方向<select name="axis"><option value="xy">水平及垂直</option>
        <option value="x">仅水平</option><option value="y">仅垂直</option></select></label>
        <label>两端过渡帧数<input name="fade" type="number" min="0" value="2"></label></div>
      <small>共用上方的追踪骨、骨内坐标、帧率和选区。按首帧接触点校正补偿骨的平移，过渡放在选区外。</small>
      <button data-measure>测量选区</button><button data-jump disabled>跳到偏移最大处</button>
      <button data-trial>试摆固定</button><button data-return disabled>返回原姿态</button>
      <button data-commit disabled>确认固定接触点</button>
    </fieldset>
    <small>红色为原轨迹，蓝色为参照，绿色为校正结果。黑圈跟随当前帧。</small>
    <output aria-live="polite" style="display:block;white-space:pre-line"></output></details>`;
  const box=host.firstElementChild,status=box.querySelector('output');
  const el=k=>box.querySelector('[name='+k+']'),button=k=>box.querySelector('[data-'+k+']');
  let draft,command,overlay,opts,before,picker;
  const activeModel=()=>draft?.active()?draft.model:model();
  function clear(){
    const old=draft;
    overlay?.remove();picker?.remove();
    draft=command=overlay=before=picker=null;
    button('jump').disabled=button('return').disabled=button('commit').disabled=true;
    status.textContent='';old?.cancel();
  }
  function update(){
    if(draft&&!draft.active()){clear();return;}
    if(overlay)overlay.update(exportPose().time,observe().modeling.bones[opts.bone],opts.point);
  }
  function action(k,fn){
    button(k).onclick=async()=>{
      try{await fn();}catch(e){clear();notify(e.message);status.textContent=e.message;}
    };
  }
  function inspect(trial){
    pause();clear();
    const m=model();
    opts={...readOptions(),move:el('move').value,reference:el('reference').value,
      axis:el('axis').value,fadeFrames:el('fade').valueAsNumber};
    if(!opts.bone)throw Error('请先选择追踪骨');
    before=sample(m,opts);
    const text=[before.frames.length+' 帧 · 最大偏移 '+fmt(before.peak.error)+' · '+fmt(before.peak.time)+' 秒',
      '相对路程 '+fmt(before.length)+' · 均方根 '+fmt(before.rms)];
    let after;
    if(trial&&before.peak.error>epsilon){
      command=pinInterval(m,opts,before.target);
      draft=preview(command,exportPose().time);
      after=sample(draft.model,{...opts,target:before.target});
      const worse=[...before.held].filter(([id,v])=>after.held.get(id)>v+epsilon).map(([id])=>id);
      const ok=after.peak.error<=epsilon&&!worse.length;
      text.push('试摆最大偏移 '+fmt(before.peak.error)+' → '+fmt(after.peak.error));
      if(worse.length)text.push('与已有固定冲突 · '+worse.join('、')+'。请缩短选区或换补偿骨。');
      if(after.peak.error>epsilon)text.push('仍有偏移。请检查投影、最终烘焙和后续约束，或换补偿骨。');
      button('return').disabled=false;button('commit').disabled=!ok;
    }else if(trial)text.push('选区内已稳定，无需再固定。');
    status.textContent=text.join('\n');button('jump').disabled=false;
    overlay=drawContact(svg(),before,after);update();
  }
  function references(){
    const move=el('move').value,ref=el('reference'),prev=ref.value;
    const bones=model().rig.bones??[],ids=bones.filter(b=>!motionParents(bones,b.id).includes(move)).map(b=>b.id);
    ref.replaceChildren(new Option('画面坐标',''),...ids.map(id=>new Option(id,id)));
    if(ids.includes(prev))ref.value=prev;
  }
  function refresh(bone){
    clear();
    const move=el('move'),prev=move.value,parents=motionParents(model().rig.bones??[],bone);
    move.replaceChildren(...parents.map(id=>new Option(id,id)));
    if(parents.length)move.value=parents.includes(prev)?prev:parents[1]??parents[0];
    references();
  }
  action('measure',()=>inspect(false));
  action('trial',()=>inspect(true));
  action('jump',()=>seek(before.peak.time));
  action('return',clear);
  action('commit',async()=>{
    if(!draft?.active()||!command)throw Error('试摆已结束，请重新试摆');
    const entry=command,id=entry.commands[0].value.id;
    clear();await dispatch(entry);
    status.textContent='已添加 '+id+'，可编辑约束权重或一次撤销。';
  });
  action('pick-point',()=>{
    pause();clear();
    const {bone}=readOptions(),matrix=observe().modeling.bones[bone];
    if(!matrix)throw Error('请先选择追踪骨');
    status.textContent='单击画面取点，按 Esc 或返回原姿态取消。';
    picker=pointPicker(svg(),matrix,p=>{clear();setLocal(p);});
    button('return').disabled=false;
    picker.tabIndex=0;picker.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();clear();}};
    picker.focus({preventScroll:true});
  });
  box.oninput=clear;el('move').onchange=references;
  box.ontoggle=()=>{if(!box.open)clear();};
  return {clear,update,refresh,activeModel};
}
