import {alphaModes,colorModes,needsFilter} from './part-blend.mjs';

export function mountPartPanel(host,{model,selected,dispatch,notify,onSave,preview,restore}){
  const box=document.createElement('fieldset');
  box.dataset.modelTool='composite';box.dataset.keywords='混合模式 Alpha 反向遮罩';
  box.innerHTML=`<legend>部件离屏合成</legend>
    <label>合成 ID<input data-id></label>
    <label>合成对象 ID<input data-target></label><button data-pick>采用当前部件</button>
    <label>颜色混合<select data-color></select></label>
    <label>Alpha 混合<select data-alpha></select></label>
    <label>整体不透明度<input data-strength type="number" min="0" max="1" value="1" step=".01"></label>
    <label>强度参数<select data-param></select></label>
    <small data-scope></small>
    <button data-preview>预览合成</button><button data-back>退出合成预览</button><button data-save>保存部件合成</button>`;
  host.append(box);
  const el=name=>box.querySelector('[data-'+name+']');
  for(const [id,label] of Object.entries(colorModes))el('color').add(new Option(label,id));
  for(const [id,label] of Object.entries(alphaModes))el('alpha').add(new Option(label,id));
  const rule=()=>({id:el('id').value.trim(),target:el('target').value.trim(),mode:el('color').value,
    alphaMode:el('alpha').value,alpha:el('strength').valueAsNumber,...el('param').value&&{parameter:el('param').value}});
  function describe(){
    const r=rule();
    el('scope').textContent=r.alphaMode==='out'?'按部件 Alpha 擦除同一父组中已绘制的底图。颜色混合不影响擦除。':
      needsFilter(r)?'先在同一父组中与已绘制的底图合成，再将结果绘入父级。可在裁剪附件上指定反向遮罩。':
      '先绘制部件内所有图层，再整体调节透明度。';
  }
  const action=fn=>async()=>{try{await fn({op:'composite.set',value:rule()});}catch(e){notify(e.message);}};
  el('pick').onclick=()=>{el('target').value=selected()??'';};
  el('preview').onclick=action(preview);el('back').onclick=restore;
  el('save').onclick=action(async cmd=>{await dispatch(cmd);onSave(cmd.value.id);});
  el('alpha').onchange=el('color').onchange=describe;
  return (kind,item)=>{
    box.hidden=kind!=='composite';if(box.hidden)return;
    el('id').value=item?.id??'';el('target').value=item?.target??selected()??'';
    el('color').value=item?.mode??'normal';el('alpha').value=item?.alphaMode??'over';el('strength').value=item?.alpha??1;
    el('param').replaceChildren(new Option('无',''),...Object.keys(model().rig.parameters).map(id=>new Option(id,id)));
    el('param').value=item?.parameter??'';describe();
  };
}
