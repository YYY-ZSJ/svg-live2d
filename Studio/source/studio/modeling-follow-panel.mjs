import {channelNames,controlPreview} from './modeling-control.mjs';
import {followChannels} from './skeleton-follow.mjs';
import {propertyKey} from './control-key.mjs';

const axes=Object.keys(followChannels);
function editor(before){
  const box=document.createElement('details');
  box.dataset.follow='';
  box.dataset.modelTool='constraint:follow';box.dataset.keywords='变换约束 反向联动';
  box.innerHTML=`<summary>分轴跟随与反向联动</summary><fieldset class="rig-controls">
    <div class="coord"><label>约束 ID<input type="text" name="id"></label><label>控制骨<select name="from"></select></label></div>
    <div data-targets></div><button data-add>添加受控骨</button>
    <div class="coord"><label>空间<select name="space"><option value="world">世界</option><option value="local">父骨局部</option></select></label>
    <label>总权重<input type="number" name="mix" min="0" max="1" step=".01"></label></div>
    <label><input name="relative" type="checkbox">相对叠加</label>
    <label data-ratio><input name="ratio" type="checkbox">输出轴长比（局部绝对）</label>
    <div data-origin class="coord"><label>原点 X<input type="number" name="ox" step="any"></label>
      <label>原点 Y<input type="number" name="oy" step="any"></label></div>
    <button data-match>按首骨原位对齐</button>
    <small>负权重反向联动。世界模式的偏移沿控制骨轴，缩放偏移采用倍率增量。</small>
    <div class="follow-row"><span>通道</span><span></span><span>权重</span><span>偏移</span></div>
    ${axes.map(k=>`<div class="follow-row"><span>${channelNames[k]}</span>
      <input aria-label="${channelNames[k]}权重滑杆" data-slide="${k}" type="range" min="-1" max="1" step=".01">
      <input aria-label="${channelNames[k]}权重" name="${k}" type="number" step=".01">
      <input aria-label="${channelNames[k]}偏移" name="d${k}" type="number" step="any"></div>`).join('')}
    <output></output>
    <button data-try>试摆</button><button data-reset>收回试摆</button>
    <button data-save>保存跟随</button>
    <label>主轴权重键<select name="axis"><option value="all">全部分轴</option>
      ${axes.map(k=>`<option value="${k}">${channelNames[k]}</option>`).join('')}</select></label>
    <button data-key>只打权重键</button><button data-read>读取当前权重</button>
    <small>保存修改基础约束。已打键的轴以动画为准。只打权重键会保留基础值。</small>
  </fieldset>`;
  before.before(box);
  return box;
}

export function mountFollowPanel(before,{model,dispatch,notify,preview,observe,exportPose,seek,onSave,onExpand}){
  const box=editor(before),field=k=>box.querySelector('[name="'+k+'"]'),btn=k=>box.querySelector('[data-'+k+']');
  const out=box.querySelector('output'),time=()=>exportPose().time,id=()=>field('id').value.trim();
  const targets=()=>Array.from(btn('targets').querySelectorAll('select'),el=>el.value);
  const source=()=>model().rig.bones??[],options=()=>source().map(b=>new Option(b.id,b.id));
  let active,loaded,stamp;
  const fail=e=>{out.textContent=e.message;notify(e.message);};
  const trial=controlPreview(box,preview,trialCommand,time,fail);
  function trialCommand(){
    const set=command(),t=time();
    const keys=(model().animation.propertyTracks??[]).filter(r=>r.kind==='constraint'&&r.target===id()&&r.keys[0][0]<=t);
    const commands=[set];
    for(const axis of axes)if(keys.some(r=>r.channel===followChannels[axis]))
      commands.push(propertyKey(model(),'constraint',id(),followChannels[axis],t,set.value.mixes[axis]));
    return commands.length===1?set:{op:'batch',commands};
  }
  function addTarget(name){
    const row=document.createElement('div');
    row.className='coord';
    row.innerHTML='<label>受控骨<select name="target"></select></label><button>移除</button>';
    const el=row.querySelector('select');
    el.replaceChildren(...options());el.value=name;
    row.querySelector('button').onclick=()=>{row.remove();trial.reset();};
    btn('targets').append(row);
  }
  function command(){
    if(!active&&model().rig.constraints?.some(c=>c.id===id()))throw Error('此 ID 已被占用');
    const axesOf=prefix=>Object.fromEntries(axes.map(k=>[k,field(prefix+k).valueAsNumber]));
    const value={...active,id:id(),type:'copy',from:field('from').value,bones:targets(),space:field('space').value,
      relative:field('relative').checked,mix:field('mix').valueAsNumber,mixes:axesOf(''),offset:axesOf('d')};
    if(value.space==='local'&&!value.relative&&field('ratio').checked)value.scaleMode='ratio';
    else delete value.scaleMode;
    if(value.relative&&value.space==='world')value.origin=[field('ox').valueAsNumber,field('oy').valueAsNumber];
    else delete value.origin;
    return {op:'constraint.set',value};
  }
  function weights(values){
    for(const k of axes)box.querySelector('[data-slide="'+k+'"]').value=field(k).value=values[k]??0;
  }
  function report(state){
    if(box.hidden||!box.open)return;
    const r=state?.modeling?.follows?.[id()];
    const message=r?axes.map(k=>channelNames[k]+' '+Number(r.output[k].toFixed(3))).join(' · '):'按首骨显示试摆结果';
    if(out.textContent!==message)out.textContent=message;
  }
  function origin(){
    btn('origin').hidden=!field('relative').checked||field('space').value!=='world';
    btn('ratio').hidden=field('relative').checked||field('space').value!=='local';
  }
  function refresh(kind,item){
    box.hidden=kind!=='constraint'||!!item&&!item.mixes;
    if(box.hidden){trial.reset();loaded=null;return;}
    const m=model(),key=m.revision+'/'+(item?.id??'');
    if(box.open)onExpand(true);
    if(loaded===m&&stamp===key)return;
    trial.reset();active=item;loaded=m;stamp=key;
    let n=1;while(m.rig.constraints?.some(c=>c.id==='follow-'+n))n++;
    field('id').value=item?.id??'follow-'+n;field('id').readOnly=!!item;
    field('from').replaceChildren(...options());field('from').value=item?.from??source()[0]?.id??'';
    btn('targets').replaceChildren();
    for(const name of item?.bones??[source()[1]?.id??''])addTarget(name);
    field('space').value=item?.space??'world';field('relative').checked=!!item?.relative;
    field('ratio').checked=item?.scaleMode==='ratio';
    field('ox').value=item?.origin?.[0]??0;field('oy').value=item?.origin?.[1]??0;origin();
    field('mix').value=item?.mix??1;weights(item?.mixes??{x:1,y:1,angle:1});
    for(const k of axes)field('d'+k).value=item?.offset?.[k]??0;
    btn('key').disabled=btn('read').disabled=!item;
    report(observe());
  }
  btn('add').onclick=()=>{
    const next=source().find(b=>b.id!==field('from').value&&!targets().includes(b.id));
    if(next)addTarget(next.id);else notify('没有其他可用骨骼');
  };
  btn('match').onclick=()=>{
    trial.reset();
    try{
      const cmd=command();
      if(!cmd.value.scaleMode)cmd.value.mix=0;
      const draft=preview(cmd,time());
      try{
        const match=draft.report.modeling.follows?.[id()]?.match;
        if(!match)throw Error('此跟随未启用，请检查套装和烘焙层');
        for(const k of axes)field('d'+k).value=match[k];
      }finally{draft.cancel();}
      trial.apply();
    }catch(e){fail(e);}
  };
  btn('read').onclick=()=>{
    trial.reset();
    const keys=observe()?.modeling.properties?.constraints?.[id()];
    weights(Object.fromEntries(axes.map(k=>[k,keys?.[followChannels[k]]??active.mixes[k]])));
  };
  function keyCommand(t){
    const k=field('axis').value;
    const commands=(k==='all'?axes:[k]).map(a=>propertyKey(model(),'constraint',id(),followChannels[a],t,field(a).valueAsNumber));
    return {op:'batch',commands};
  }
  for(const action of ['save','key'])btn(action).onclick=async()=>{
    trial.reset();
    try{
      const t=time(),name=id();
      await dispatch(action==='save'?command():keyCommand(t));onSave(name);await seek(t);
    }catch(e){fail(e);}
  };
  for(const k of axes){
    const slide=box.querySelector('[data-slide="'+k+'"]');
    slide.oninput=()=>{field(k).value=slide.value;trial.schedule();};
    field(k).oninput=()=>{slide.value=field(k).value;};
  }
  field('relative').onchange=field('space').onchange=origin;
  btn('try').onclick=trial.apply;btn('reset').onclick=trial.reset;
  box.addEventListener('toggle',()=>{if(!box.hidden){onExpand(box.open);report(observe());}});
  return {refresh,observe:report};
}
