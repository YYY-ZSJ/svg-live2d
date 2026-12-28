import {controlKey} from './control-key.mjs';

import {channelNames,controlPreview,defaultRange} from './modeling-control.mjs';

function sliderEditor(before){
  const pane=document.createElement('fieldset');
  pane.dataset.slider='';
  pane.dataset.modelTool='slider';pane.dataset.keywords='滑块';
  pane.className='rig-controls';
  pane.innerHTML=`<legend>用控制值选取片段姿态</legend>
    <label>滑块 ID<input type="text" name="id"></label><label>姿态片段<select name="clip"></select></label>
    <label>控制来源<select name="source"><option value="value">手动值</option>
      <option value="parameter">参数</option><option value="bone">控制骨</option></select></label>
    <label>输入参数<select name="parameter"></select></label>
    <div class="coord"><label>控制骨<select name="bone"></select></label><label>骨通道<select name="channel"></select></label></div>
    <div class="coord"><label>起始输入<input type="number" step="any" name="start"></label>
      <label>结束输入<input type="number" step="any" name="end"></label></div>
    <div class="coord"><label>混合权重<input type="number" step=".01" min="0" max="1" name="mix"></label>
      <label>控制值<input type="number" step="any" name="value"></label></div>
    <details><summary>片段区间与混合方式</summary>
      <div class="coord"><label>起秒<input type="number" step="any" min="0" name="from" placeholder="0"></label>
        <label>止秒<input type="number" step="any" min="0" name="to" placeholder="片段末"></label></div>
      <label>应用方式<select name="mode"><option value="override">覆盖</option><option value="add">叠加</option></select></label>
      <label><input name="loop" type="checkbox">超出范围时循环</label></details>
    <input type="range" name="preview" aria-label="拖动试摆滑块" step="any">
    <output aria-live="off"></output>
    <button data-try>试摆</button><button data-back>返回原姿态</button><button data-save>保存滑块</button>
    <button data-key>保存并打控制键</button>
    <small>试摆不发事件。起止值反填可反向采样。控制骨读取约束前的局部值，打键位置为主时间轴当前帧。</small>`;
  before.before(pane);
  return pane;
}

export function mountSliderPanel(before,{model,dispatch,notify,preview,observe,exportPose,seek,onSave}){
  const pane=sliderEditor(before);
  const get=k=>pane.querySelector('[name="'+k+'"]'),button=k=>pane.querySelector('[data-'+k+']');
  const status=pane.querySelector('output'),num=k=>get(k).valueAsNumber;
  const val=k=>get(k).value,set=(k,v)=>get(k).value=v;
  let active,stamp;
  const options=(key,list,selected)=>{
    get(key).replaceChildren(...list.map(([id,name])=>new Option(name??id,id)));
    set(key,selected??list[0]?.[0]??'');
  };
  options('channel',Object.entries(channelNames));
  function extent(){
    const limits=[num('start'),num('end')],range=get('preview');
    range.disabled=!limits.every(Number.isFinite)||limits[0]===limits[1];
    if(range.disabled)return;
    range.min=Math.min(...limits);range.max=Math.max(...limits);range.value=val('value');
  }
  function fields(){
    const mode=val('source');
    get('parameter').parentElement.hidden=mode!=='parameter';
    get('bone').closest('.coord').hidden=mode!=='bone';
    button('key').hidden=mode==='value';
    extent();
  }
  function useRange(){
    const p=model().rig.parameters[val('parameter')],c=val('channel');
    let range=[0,1];
    if(val('source')==='parameter'&&p)range=[p.min,p.max];
    if(val('source')==='bone')range=defaultRange(c);
    set('start',range[0]);set('end',range[1]);set('value',(range[0]+range[1])/2);fields();
  }
  function command(key){
    const source=val('source'),value={id:val('id').trim(),clip:val('clip'),range:[num('start'),num('end')],mix:num('mix')};
    if(!value.clip)throw Error('请先创建姿态片段');
    value[source]=source==='value'?num('value'):val(source);
    if(source==='bone')value.channel=val('channel');
    if(val('from')||val('to')){
      const d=model().animation.clips.find(c=>c.id===value.clip).duration;
      value.window=[val('from')?num('from'):0,val('to')?num('to'):d];
    }
    if(val('mode')==='add')value.mode='add';
    if(get('loop').checked)value.loop=true;
    const set={op:'slider.set',value};
    if(!key||source==='value')return set;
    const cmd=controlKey(model(),value,exportPose().time,num('value'));
    return {op:'batch',commands:[set,cmd]};
  }
  function report(state){
    if(pane.hidden||!pane.closest('details').open)return;
    const read=state?.modeling?.sliders?.[val('id')];
    if(!read)return;
    const text='输入 '+Number(read.value.toFixed(3))+' · 片段 '+read.local.toFixed(3)+' s · '+(read.fraction*100).toFixed(1)+'%';
    if(status.textContent!==text)status.textContent=text;
  }
  const trial=controlPreview(pane,preview,()=>command(true),()=>exportPose().time,e=>{status.textContent=e.message;notify(e.message);});
  const save=key=>async()=>{
    trial.reset();
    try{
      const id=val('id').trim(),t=exportPose().time;
      await dispatch(command(key));onSave(id);if(key)await seek(t);
    }catch(e){status.textContent=e.message;notify(e.message);}
  };
  get('clip').onchange=()=>{set('from','');set('to','');};
  for(const k of ['parameter','channel','source'])get(k).onchange=useRange;
  for(const k of ['start','end','value'])get(k).oninput=extent;
  get('preview').oninput=()=>{
    set('value',Number(num('preview').toFixed(6)));trial.schedule();
  };
  button('try').onclick=trial.apply;button('back').onclick=trial.reset;
  button('save').onclick=save(false);button('key').onclick=save(true);
  function refresh(next,item,initial){
    pane.hidden=next!=='slider';
    if(pane.hidden){trial.reset();active=null;return;}
    const m=model(),s=item??initial;
    if(active===m&&stamp===m.revision+'/'+s.id)return;
    trial.reset();active=m;stamp=m.revision+'/'+s.id;
    const {rig,animation}=m;
    set('id',s.id);
    options('clip',(animation.clips??[]).map(c=>[c.id,(c.label??c.id)+' · '+c.duration+' s']),s.clip);
    options('parameter',Object.keys(rig.parameters).map(id=>[id]),s.parameter);
    options('bone',(rig.bones??[]).map(b=>[b.id]),s.bone);set('channel',s.channel??'angle');
    set('source',s.bone?'bone':s.parameter&&val('parameter')?'parameter':'value');
    set('start',s.range[0]);set('end',s.range[1]);set('mix',s.mix??1);
    set('from',s.window?.[0]??'');set('to',s.window?.[1]??'');
    set('mode',s.mode??'override');get('loop').checked=!!s.loop;
    set('value',s.value??observe()?.modeling?.sliders?.[s.id]?.value??s.range[0]);
    get('id').readOnly=!!item;fields();
    status.textContent=animation.clips?.length?'拖动滑杆试摆当前帧':'请先创建一个动作片段';report(observe());
  }
  return {refresh,observe:report,focus:()=>get('id').focus()};
}
