import {captureLibrary,importLibrary} from './binding-template.mjs';
import {measureModelingSource} from './modeling-panel.mjs';
import {templateMapping} from './template-mapping-panel.mjs';

export function mountTemplatePanel({host,model,index,preview,restore,notify,dispatch,saveAs,seek}){
  host.innerHTML=`<details><summary>跨工程关键形模板</summary>
    <p>可复用的绑定与动作库</p>
    <label>保存哪些关键形<select name="forms" multiple size="4"></select></label>
    <label>保存哪些轮廓键<select name="outlines" multiple size="3"></select></label>
    <label>保存哪些骨骼<select name="bones" multiple size="4"></select></label>
    <label>保存哪些蒙皮<select name="skins" multiple size="4"></select></label>
    <label>保存哪些动作<select name="clips" multiple size="4"></select></label>
    <label><input type="checkbox" name="master">把主轴直接键存成片段（不含混合层）</label>
    <button data-save>保存关键形模板</button>
    <small>支持多选。只存动作时会记录必要的骨架和材料参考，不包含原图、历史或声音。只选关键形仍可保存为独立模板。</small>
    <label>模板文件<input type="file" accept=".json"></label>
    <div data-pairs hidden>
      <label>模板中的引用<select name="sourceId"></select></label>
      <label>目标工程对应项<select name="targetId"></select></label>
      <label><input type="checkbox" name="mirror">左右镜像绑定与动作</label>
      <small>选择对应项后会同步更新下方映射。默认保留已有同名目标。</small>
    </div>
    <label>部件与参数映射<textarea rows="6">{"parts":{},"bones":{},"parameters":{},"mirror":false,"prefix":"copy-","maxDistance":0}</textarea></label>
    <label><input type="checkbox" name="create" checked>在目标工程建立缺少的参数</label>
    <label><input type="checkbox" name="replace">允许替换所选部件的已有蒙皮绑定</label>
    <button data-view>检查并试放</button><button data-cancel>退出试放</button>
    <div data-draft hidden><label>试放动作<select name="sample" aria-label="试放动作"></select></label>
    <label>试放进度<input type="range" min="0" max="1" step=".001" value=".5"></label>
    <small>临时层沿主轴试放，导入后保留动作片段，原编排不变。</small></div>
    <pre style="white-space:pre-wrap"></pre><button disabled data-apply>导入匹配项</button></details>`;
  const el=s=>host.querySelector(s),panel=el('details'),apply=el('[data-apply]'),sample=el('[name=sample]'),progress=el('[type=range]');
  function measurements(outlines=[],parts={}){
    const paths=new Set(outlines.map(f=>parts[f.target]??f.target));
    return id=>{
      const {bounds,center:[x,y],size:[w,h]}=measureModelingSource(model(),id);
      // A cage's safety margin would distort the ratio of local handle offsets.
      if(!paths.has(id))return bounds;
      if(!(w>0&&h>0))throw Error(id+' 轮廓宽或高为零，请在 transfer 中指定局部 sourceBounds 和 bounds');
      return [x-w/2,y-h/2,w,h];
    };
  }
  let pending;
  const reset=()=>{pending=null;apply.disabled=true;el('[data-draft]').hidden=true;};
  const cancel=()=>{if(pending)restore();reset();};
  const run=fn=>async()=>{try{await fn();}catch(e){notify(e.message);}};
  const pairs=templateMapping({el,model,index,notify});
  el('[data-save]').onclick=run(()=>{
    const selection=Object.fromEntries([...host.querySelectorAll('select[multiple]')].map(s=>[s.name,[...s.selectedOptions].map(o=>o.value)]));
    selection.master=el('[name=master]').checked;
    const outlines=model().rig.outlines?.filter(f=>selection.outlines.includes(f.id));
    const data=captureLibrary(model(),selection,measurements(outlines));
    saveAs(data.clips?'bindings.json':'forms.json',JSON.stringify(data,null,2),'application/json');
  });
  host.oninput=e=>{if(!e.target.closest('[data-draft]'))cancel();};
  function audition(){
    const clip=pending.commands.find(c=>c.op==='motion-clip'&&c.id===sample.value);
    if(!clip)return preview(pending);
    const {duration,layers=[]}=model().animation;
    let id='template-preview';
    while(layers.some(l=>l.id===id))id+='-';
    const layer={op:'motion-layer',id,clip:clip.id,rate:clip.duration/duration};
    preview({...pending,commands:[...pending.commands,layer]});
    seek(progress.valueAsNumber*duration);
  }
  sample.onchange=run(audition);
  progress.oninput=()=>seek(progress.valueAsNumber*model().animation.duration);
  el('[data-view]').onclick=run(async()=>{
    cancel();
    const template=await pairs.load(),mapping=JSON.parse(el('textarea').value);
    mapping.createParameters=el('[name=create]').checked;
    mapping.replaceBindings=el('[name=replace]').checked;
    const measure=measurements(template.outlines,mapping.parts);
    const {command,skipped,notes}=importLibrary(model(),index(),template,measure,mapping);
    el('pre').textContent=['匹配 '+command.commands.length+' 项，跳过 '+skipped.length+' 项',...notes,...skipped.map(s=>'跳过 '+s)].join('\n');
    if(!command.commands.length)return;
    const clips=command.commands.filter(c=>c.op==='motion-clip');
    sample.replaceChildren(...clips.map(c=>new Option(c.label||c.id,c.id)));
    pending=command;
    try{audition();el('[data-draft]').hidden=!clips.length;apply.disabled=false;}
    catch(e){cancel();throw e;}
  });
  el('[data-cancel]').onclick=cancel;
  apply.onclick=run(async()=>{await dispatch(pending);reset();});
  function refresh(){
    reset();
    if(!panel.open)return;
    pairs.refresh();
    const {rig,animation}=model();
    for(const s of host.querySelectorAll('select[multiple]')){
      const list=(s.name==='clips'?animation:rig)[s.name]??[];
      s.replaceChildren(...list.map(f=>new Option(f.id+(f.target?' · '+f.target:''),f.id)));
    }
  }
  panel.ontoggle=()=>{if(!panel.open)cancel();refresh();};return refresh;
}
