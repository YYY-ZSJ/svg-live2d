import {channelNames,controlPreview} from './modeling-control.mjs';
import {mappingHandle} from './modeling-mapping-stage.mjs';
import {mappingRows} from './modeling-mapping-rows.mjs';
import {mappingValue,inputSpace,mixChannel} from './channel-mapping.mjs';
import {mappingKeys} from './mapping-control.mjs';
import {propertyKey} from './control-key.mjs';

function editor(before){
  const box=document.createElement('details');
  box.dataset.mapping='';
  box.dataset.modelTool='constraint:mapping';box.dataset.keywords='映射约束';
  const spaces='<option value="local">父骨局部</option><option value="world">世界</option>';
  box.innerHTML=`<summary>控制骨跨通道映射</summary><fieldset class="rig-controls">
    <label>约束 ID<input type="text" name="id"></label>
    <div class="coord"><label>控制骨<select name="source"></select></label>
      <label>被控骨<select name="target"></select></label></div>
    <div class="coord"><label>输入空间<select name="inputSpace">${spaces}</select></label>
      <label>输出空间<select name="space">${spaces}</select></label></div>
    <label>总权重<input type="number" name="mix" step=".01" min="0" max="1"></label>
    <div data-rows></div>
    <label>源通道试摆值<input type="number" step="any" name="value"></label>
    <input name="range" type="range" step="any" aria-label="试摆控制骨">
    <output></output>
    <button data-try>试摆</button><button data-back>返回原姿态</button>
    <button data-save>保存映射</button><button data-key>保存并打控制键</button>
    <button data-weight>只打本行权重键</button>
    <small>拖动轴线上圆环可试摆位置。世界空间按画布轴取值。父骨局部按各自父骨的轴取值。输出在两端限幅。试摆值只在打控制键时写入主轴。</small>
  </fieldset>`;
  before.before(box);
  return box;
}

const fmt=n=>Number(n.toFixed(3));
export function mountMappingPanel(before,{model,preview,observe,exportPose,dispatch,seek,onSave,notify,svg,pause,onExpand}){
  const box=editor(before),field=k=>box.querySelector('[name="'+k+'"]'),btn=k=>box.querySelector('[data-'+k+']');
  const status=box.querySelector('output'),range=field('range'),val=field('value');
  const id=()=>field('id').value.trim(),time=()=>exportPose().time;
  let loaded,stamp,active;
  const fail=e=>{status.textContent=e.message;notify(e.message);};
  const rows=mappingRows(box.querySelector('[data-rows]'),setRange);
  const trial=controlPreview(box,preview,()=>command(true),time,fail);
  const stage=mappingHandle(box,svg,pause,v=>{range.value=v;range.oninput();});
  function report(state){
    if(box.hidden)return;
    const r=state?.modeling?.mappings?.[id()];
    stage.draw(r,rows.current());
    if(!box.open||!rows.current())return;
    if(!r){status.textContent='拖动试摆，检查约束执行时的输入和输出';return;}
    const line=rows.current(),input=mappingValue(r.input,line,r.inputSpace);
    const lines=Object.keys(r.weights).map(k=>channelNames[k]+' '+fmt(r.output[k])+'（权重 '+fmt(r.weights[k])+ '）');
    const text=channelNames[line.from]+' '+fmt(input)+' → '+lines.join('、');
    if(status.textContent!==text)status.textContent=text;
  }
  function setRange(r,selected){
    range.disabled=!r.input.every(Number.isFinite)||r.input[0]===r.input[1];
    if(!range.disabled){range.min=Math.min(...r.input);range.max=Math.max(...r.input);}
    const state=observe()?.modeling?.mappings?.[id()];
    if(selected)val.value=state?mappingValue(state.input,r,state.inputSpace):r.input[0];
    range.value=val.value;
    btn('weight').disabled=!active?.mappings.some(m=>m.to===r.to);
    if(selected)report(observe());
  }
  function definition(){
    return {...active,id:id(),type:'copy',from:field('source').value,bone:field('target').value,
      space:field('space').value,inputSpace:field('inputSpace').value,mix:field('mix').valueAsNumber,mappings:rows.read()};
  }
  function control(value,t){
    if(value.inputSpace==='local')return {from:value.from};
    const state=observe()?.modeling?.mappings?.[value.id];
    if(state?.source&&state.from===value.from)return state;
    const staged=preview({op:'constraint.set',value},t);
    try{
      const next=staged.report.modeling.mappings?.[value.id];
      if(!next)throw Error('当前姿态未启用此映射，请检查套装和烘焙层');
      return next;
    }finally{staged.cancel();}
  }
  function command(writeKey){
    const value=definition(),set={op:'constraint.set',value};
    if(!writeKey)return set;
    const t=time(),r=rows.current(),keys=mappingKeys(model(),control(value,t),r.from,t,val.valueAsNumber);
    return {op:'batch',commands:[set,...keys]};
  }
  const save=mode=>async()=>{
    trial.reset();
    try{
      const t=time(),row=rows.current(),target=id();
      const cmd=mode==='weight'?propertyKey(model(),'constraint',target,mixChannel(row.to),t,row.mix):command(mode==='key');
      await dispatch(cmd);onSave(target);await seek(t);
    }catch(e){fail(e);}
  };
  function refresh(kind,item){
    box.hidden=kind!=='constraint'||!!item&&!(item.type==='copy'&&item.mappings);
    if(box.hidden){stage.hide();trial.reset();loaded=null;return;}
    const m=model(),current=m.revision+'/'+(item?.id??'');
    if(box.open)onExpand(true);
    if(loaded===m&&stamp===current)return;
    const previous=loaded===m&&item?.id===id()?rows.current()?.to:null;
    trial.reset();loaded=m;stamp=current;active=item;
    const bones=m.rig.bones??[],ids=new Set(m.rig.constraints?.map(c=>c.id));
    let n=1;while(ids.has('map-'+n))n++;
    field('id').value=item?.id??'map-'+n;field('id').readOnly=!!item;
    for(const k of ['source','target'])field(k).replaceChildren(...bones.map(b=>new Option(b.id,b.id)));
    field('source').value=item?.from??bones[0]?.id??'';
    field('target').value=item?.bone??bones[1]?.id??'';
    field('space').value=item?.space??'local';field('inputSpace').value=item?inputSpace(item):'local';
    field('mix').value=item?.mix??1;
    status.textContent=bones.length<2?'请先建立两根骨骼':'拖动试摆，检查约束执行时的输入和输出';
    rows.load(item?.mappings,previous);
  }
  range.oninput=()=>{val.value=Number(range.valueAsNumber.toFixed(6));trial.schedule();};
  val.oninput=()=>{range.value=val.value;};
  btn('try').onclick=trial.apply;btn('back').onclick=trial.reset;
  for(const k of ['save','key','weight'])btn(k).onclick=save(k);
  const host=box.parentElement.closest('details');
  host.addEventListener('toggle',()=>{if(!box.hidden)report(observe());});
  box.addEventListener('toggle',()=>{if(!box.hidden){onExpand(box.open);report(observe());}});
  return {refresh,observe:report};
}
