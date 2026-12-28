import {components,channelCommand} from './timeline-channel.mjs';
import {canEase,defaultEase,keyCurve,keyTime} from './timeline-rows.mjs';
import {frameNumber} from './timeline-timing.mjs';
import {near} from './motion-key-shift.mjs';

export const fields=`<details data-keywords="变形 约束 骨骼 材质 事件 调速 镜像 关键帧表" class="motion-sheet">
  <summary>跨轨关键帧与曲线</summary>
  <div role="separator" aria-label="调整时间轴高度" aria-orientation="horizontal" tabindex="0"
    data-split title="拖动或用上下键调整时间轴高度 · 双击复位"></div>
  <div class="sheet-bar">
    <select data-clip aria-label="时间轴"></select>
    <input data-filter type="search" aria-label="筛选关键帧轨道" placeholder="筛选轨道、部件、ID" autocomplete="off">
    <button data-wide aria-expanded="false">展开工作区</button>
    <label>帧率 <input data-fps type="number" value="24" min="1" max="240"></label>
    <label>缩放 <select data-zoom><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option><option value="8">8×</option><option value="16">16×</option><option value="32">32×</option><option value="frame">逐帧</option></select></label>
    <label><input type="checkbox" data-link>联动切线</label>
    <label><input type="checkbox" data-auto>自动打键</label>
    <button data-full>全段</button><button data-clear>清选</button>
  </div>
  <div class="sheet-content">
    <div class="sheet-graph">
      <div data-rows>
        <div data-grid>
          <button data-all title="全选或取消勾选轨道">全部轨道</button>
          <svg data-ruler height="24" aria-label="帧标尺"></svg>
          <div data-labels></div>
          <svg data-plot tabindex="0" aria-label="跨轨关键帧表"></svg>
        </div>
      </div>
      <div data-hint>密集轨可逐帧放大，按 [ ] 逐键定位。Ctrl 加选，Shift 连选，框选跨轨。拖动改时间，Alt 保留小数帧。方点调切线。</div>
      <div class="sheet-keys" role="group" aria-label="编辑所选关键帧">
        <button data-prev title="选择上一键 · [">上一键</button>
        <button data-next title="选择下一键 · ]">下一键</button>
        <button data-earlier title="提前一帧 · ←" aria-label="提前一帧">−1 帧</button>
        <button data-later title="推后一帧 · →" aria-label="推后一帧">+1 帧</button>
        <button data-cut title="剪切关键帧 · Ctrl+X">剪切键</button>
        <button data-copy title="复制关键帧 · Ctrl+C">复制键</button>
        <button data-paste title="在当前帧粘贴 · Ctrl+V" disabled>粘贴键</button>
        <button data-delete title="删除所选关键帧 · Delete">删除键</button>
        <output aria-live="polite" data-status></output>
      </div>
    </div>
    <div class="sheet-edit">
      <div class="sheet-line"><label>当前帧<input type="number" data-cursor step="any" min="0" value="0"></label>
        <label data-field>分量<select data-part></select></label>
        <label data-read>数值<input type="number" data-input step="any"></label>
        <label data-pick>附件<select data-choice></select></label>
        <label data-text>绘序<input type="text" data-order placeholder="用逗号分隔"></label>
        <label data-name>事件名<input type="text" data-event></label>
        <button data-write>打键</button></div>
      <div class="sheet-line"><label>源起帧<input type="number" step="any" data-from value="0"></label>
        <label>源末帧<input type="number" step="any" data-to></label>
        <label>目标起帧<input type="number" step="any" data-start value="0"></label>
        <label>目标末帧<input type="number" step="any" data-end></label></div>
      <div class="sheet-line"><label>已选键的出段曲线<input type="text" data-curve placeholder="保留 / smooth / x1,y1,x2,y2"></label>
        <button data-apply-curve>套用</button><button data-copy-curve>复制</button><button data-paste-curve disabled>粘贴</button></div>
      <div class="sheet-line"><label>复制目标<select data-destination></select></label>
        <label>粘贴方式<select data-target></select></label></div>
      <div class="sheet-checks"><label><input type="checkbox" data-resize>同步时长</label>
        <label><input type="checkbox" data-reverse>镜像时间</label>
        <label><input type="checkbox" data-mirror>左右镜像</label>
        <label><input type="checkbox" data-fit>适配比例</label>
        <label><input type="checkbox" data-replace>覆盖同帧</label></div>
      <button data-run>应用到选区</button>
    </div>
  </div>
</details>`;

export function keyFields(get,model,read,submit,changePart,seek){
  const showing=(name,show)=>{get(name).hidden=!show;};
  const cursor=()=>get('cursor').valueAsNumber/read().fps;
  let shown;
  function refresh(){
    const {focus,active,time,owner,fps}=read(),row=focus?.row;
    const type=row?.type,numeric=!!row?.record||type==='param';
    const fields={field:type==='material'||type==='final'||row?.channel==='offsets',read:numeric&&!['slot','order'].includes(type),pick:type==='slot',text:type==='order',name:type==='events'};
    for(const [k,v] of Object.entries(fields))showing(k,v);
    get('cursor').value=frameNumber(time,fps);get('cursor').max=frameNumber(owner.duration,fps);
    get('write').disabled=!numeric&&type!=='events';
    if(!row){
      get('copy-curve').disabled=true;get('curve').value='';return;
    }
    const k=row.keys.find(k=>near(keyTime(k),time)&&(!active?.event||k.id===active.event));
    const value=focus.sample?.(time);
    if(fields.field&&shown!==focus)get('part').replaceChildren(...components(row).map((name,i)=>new Option(name,String(i),false,i===focus.part)));
    if(fields.read)get('input').value=k?focus.keys[row.keys.indexOf(k)][1]:Number(value.toFixed(6));
    if(fields.pick){
      const slot=model().rig.slots.find(s=>s.id===row.target);
      if(shown!==focus)get('choice').replaceChildren(new Option('隐藏',''),...Object.keys(slot.choices).map(id=>new Option(id,id)));
      get('choice').value=value??'';
    }
    shown=focus;
    if(fields.name)get('event').value=k?.name??'';
    if(fields.text)get('order').value=value?.join(', ')??'';
    get('copy-curve').disabled=!k||!canEase(row);
    if(k&&canEase(row))get('curve').value=keyCurve(k)??defaultEase(row);
    else get('curve').value='';
  }
  function write(){
    const {focus,clip,active,owner}=read(),type=focus?.row.type;
    if(!focus)return;
    const time=cursor();
    if(type==='events'){
      const current=owner.events.find(e=>e.id===active?.event&&near(e.time,time));
      let id=current?.id??'event',n=1;
      if(!current)while(owner.events.some(e=>e.id===id))id='event-'+n++;
      return submit({op:'motion-event',clip,time,id,name:get('event').value.trim()});
    }
    let value=get('input').valueAsNumber;
    if(type==='slot')value=get('choice').value||null;
    if(type==='order'){
      const text=get('order').value.trim();
      value=text?text.split(',').map(s=>s.trim()):null;
    }
    return submit(channelCommand(focus,clip,time,value));
  }
  get('part').onchange=()=>changePart(+get('part').value);
  get('cursor').onchange=()=>seek(cursor());
  get('write').onclick=write;
  for(const name of ['input','choice','order','event'])get(name).onchange=()=>{if(get('auto').checked)write();};
  return refresh;
}
