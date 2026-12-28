import {mountVisemes} from './viseme-panel.mjs';
import {mountBakePanel} from './bake-panel.mjs';
import {readBase64File} from './import-browser.mjs';
import {voiceTakeCommand} from './performance-clips.mjs';
import {envelopeDefaults} from './performance-wav.mjs';

export function mountPerformancePanel(context) {
  const {host,model,dispatch,notify,observe,seek}=context;
  host.innerHTML='<details><summary>表情与录音口型</summary><label>表情预设<select data-perf="preset"></select></label>'+
    '<label>预设 ID<input data-perf="id" placeholder="smile"></label><label>名称<input data-perf="label"></label>'+
    '<div data-perf="values"></div><button data-perf="capture">读取当前姿态</button> <button data-perf="save">保存所选参数为表情</button> <button data-perf="delete">删除预设</button>'+
    '<label>表情混合层 ID<input data-perf="layer"></label><label>开始 / 秒<input type="number" step="any" value="0" data-perf="start"></label>'+
    '<label>结束 / 秒<input type="number" step="any" data-perf="end"></label><label>表情强度<input type="number" min="0" max="1" step=".05" value="1" data-perf="weight"></label>'+
    '<label>混合方式<select data-perf="mode"><option value="override">覆盖</option><option value="add">叠加</option></select></label>'+
    '<label>淡入 / 秒<input data-perf="fadeIn" type="number" step="any" value="0"></label><label>淡出 / 秒<input data-perf="fadeOut" type="number" step="any" value="0"></label>'+
    '<button data-perf="mix">应用表情到时间轴</button> <button data-perf="unmix">移除此混合层</button>'+
    '<div data-perf="capturePane"></div>'+
    '<div data-perf="mouthPane"></div>'+
    '<h4>WAV 口型</h4><label>已有录音片段<select data-perf="voice"></select></label><label>片段 ID<input data-perf="voiceId" placeholder="dialogue"></label>'+
    '<label>口型参数<select data-perf="parameter"></select></label><label>本地录音<input data-perf="file" type="file" accept=".wav,audio/wav,audio/x-wav"></label>'+
    '<label>工程资源 URI<input data-perf="uri" placeholder="audio/line.wav"></label><label>主轴开始 / 秒<input data-perf="offset" type="number" step="any" value="0"></label>'+
    '<label>闭口参数值<input data-perf="closed" type="number" step="any"></label><label>张口参数值<input data-perf="open" type="number" step="any"></label>'+
    '<details><summary>音量包络设置</summary><div data-perf="settings"></div></details>'+
    '<button data-perf="generate">导入录音并生成口型</button> <button data-perf="regenerate">重算本片段的口型关键帧</button><p><output data-perf="summary"></output></p></details>';
  const field=id=>host.querySelector('[data-perf="'+id+'"]'),pane=host.firstElementChild;
  const refreshMouth=mountVisemes(field('mouthPane'),context);
  const refreshBake=mountBakePanel(field('capturePane'),context);
  const number=id=>field(id).valueAsNumber, text=id=>field(id).value.trim();
  const choose=(select,options)=>{const value=select.value;select.replaceChildren(...options.map(([id,label])=>new Option(label,id)));if(options.some(([id])=>id===value))select.value=value;};
  const clips=()=>model().animation.clips??[],current=id=>clips().find(c=>c.id===field(id).value);
  for(const [key,label] of Object.entries({fps:'每秒关键帧',window:'均方根窗口 / 秒',floor:'底噪',reference:'满张音量',attack:'张口响应 / 秒',release:'闭口响应 / 秒'})){
    const row=document.createElement('label'),input=document.createElement('input');
    row.textContent=label;input.type='number';input.step='any';input.dataset.perf=key;input.value=envelopeDefaults[key];row.append(input);field('settings').append(row);
  }
  function parameters(clip){
    const owner=field('values');owner.replaceChildren();
    for(const [id,p] of Object.entries(model().rig.parameters)){
      const row=document.createElement('label'),select=document.createElement('input'),value=document.createElement('input');
      select.type='checkbox';select.dataset.parameter=id;select.checked=Object.hasOwn(clip?.tracks??{},id);
      value.type='number';value.min=p.min;value.max=p.max;value.step='any';value.value=clip?.tracks[id]?.[0][1]??observe()?.pose?.[id]??p.default??0;
      value.setAttribute('aria-label',(p.label??id)+' 表情值');row.append(select,p.label??id,value);owner.append(row);
    }
  }
  function preset(){
    const c=current('preset');field('id').value=c?.id??'';field('label').value=c?.label??'';parameters(c);
    const layer=model().animation.layers?.find(l=>l.clip===c?.id);
    field('layer').value=layer?.id??(c?c.id+'-mix':'');
    for(const [key,fallback] of Object.entries({start:0,end:model().animation.duration,weight:1,mode:'override',fadeIn:0,fadeOut:0}))field(key).value=layer?.[key]??fallback;
  }
  function limits(){
    const p=model().rig.parameters[field('parameter').value];field('closed').value=p?.min??0;field('open').value=p?.max??1;
  }
  function voice(){
    const c=current('voice'),v=c?.performance;
    field('voiceId').value=c?.id??'';field('uri').value=v?.uri??'';field('offset').value=model().animation.layers?.find(l=>l.clip===c?.id)?.start??0;
    if(v){field('parameter').value=v.parameter;field('closed').value=v.closed;field('open').value=v.open;}
    else limits();
    for(const [key,val] of Object.entries(v?.settings??envelopeDefaults))field(key).value=val;
    field('summary').textContent=v?c.tracks[v.parameter].length+' 个可编辑关键帧 · '+c.duration.toFixed(3)+' s · SHA-256 '+v.sha256:'';
    field('regenerate').disabled=!c;
  }
  function refresh(){
    refreshBake();refreshMouth();
    if(!pane.open)return;
    choose(field('preset'),[['','新建表情'],...clips().filter(c=>c.performance?.kind==='expression').map(c=>[c.id,c.label])]);
    choose(field('voice'),[['','新建录音片段'],...clips().filter(c=>c.performance?.kind==='wav-envelope').map(c=>[c.id,c.label])]);
    choose(field('parameter'),Object.entries(model().rig.parameters).map(([id,p])=>[id,p.label??id]));preset();voice();
  }
  const action=(key,fn)=>field(key).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};
  pane.ontoggle=refresh;field('preset').onchange=preset;field('voice').onchange=voice;field('parameter').onchange=limits;
  field('file').onchange=()=>{const f=field('file').files[0];if(f&&!field('uri').value)field('uri').value='audio/'+f.name;};
  action('capture',()=>{const pose=observe().pose;for(const row of field('values').children){const [check,value]=row.querySelectorAll('input');value.value=pose[check.dataset.parameter];}});
  action('save',async()=>{
    const values={};for(const row of field('values').children){const [check,value]=row.querySelectorAll('input');if(check.checked)values[check.dataset.parameter]=value.valueAsNumber;}
    const id=text('id');await dispatch({op:'expression-set',id,label:text('label')||id,values});refresh();field('preset').value=id;preset();
  });
  action('delete',()=>dispatch({op:'motion-clip-remove',id:field('preset').value}));
  action('unmix',()=>dispatch({op:'motion-layer-remove',id:text('layer')}));
  action('mix',async()=>{
    const clip=field('preset').value,start=number('start');
    if(!clip)throw Error('请先保存一个表情');
    await dispatch({op:'motion-layer',id:text('layer'),clip,start,end:number('end'),weight:number('weight'),mode:text('mode'),fadeIn:number('fadeIn'),fadeOut:number('fadeOut')});seek(start);
  });
  const input=()=>({id:text('voiceId'),parameter:text('parameter'),uri:text('uri'),closed:number('closed'),open:number('open'),settings:Object.fromEntries(Object.keys(envelopeDefaults).map(key=>[key,number(key)]))});
  action('generate',async()=>{
    const f=field('file').files[0],m=model(),revision=m.revision,options=input(),start=number('offset');
    const data=f?await readBase64File(f):m.resources?.[options.uri]?.data;
    if(!data)throw Error('请选本地 WAV，或填写已有录音的资源 URI');
    const command=voiceTakeCommand(m,{...options,data,start});command.expectRevision=revision;
    await dispatch(command);field('file').value='';refresh();field('voice').value=options.id;voice();seek(start);
  });
  action('regenerate',()=>dispatch({op:'lip-sync',...input()}));
  refresh.observe=refreshMouth.observe;
  return refresh;
}
