import {timelineOwner} from './motion-owner.mjs';
import {timelineRows} from './timeline-rows.mjs';
import {frameNumber} from './timeline-timing.mjs';
import {boundsOf} from './timeline-gestures.mjs';

function curveField(input){
  const text=input.value.trim();
  return text.includes(',')?text.split(',').map(t=>t.trim()?Number(t):NaN):text||undefined;
}
export function sheetActions(get,read,{clear,submit,status}){
  const val=k=>get(k).value,checked=k=>get(k).checked;
  const times=['from','to','start','end'];
  const interval=({from,to})=>{
    const {fps}=read();
    get('from').value=get('start').value=frameNumber(from,fps);
    get('to').value=get('end').value=frameNumber(to,fps);
  };
  const full=()=>interval({from:0,to:read().owner.duration});
  function list(){
    const {model,clip}=read(),target=val('target'),destination=val('destination');
    const owner=timelineOwner(model,destination).owner;
    const same=destination===clip;
    get('target').replaceChildren(...(same?[new Option('原位调整','')]:[]),new Option('复制对应轨','*'),
      ...timelineRows(owner).map(r=>new Option(r.label,r.id)));
    if([...get('target').options].some(o=>o.value===target))get('target').value=target;
    get('resize').disabled=!same||!!val('target')||!!read().filter;
    if(get('resize').disabled)get('resize').checked=false;
  }
  function source(){
    const {selected,checked}=read();
    if(selected.size){
      const items=[...selected.values()];
      return {items,...boundsOf(items)};
    }
    if(checked.size)return {rows:[...checked]};
    const {filter,channels}=read();
    return filter?{rows:channels.map(c=>c.row.id)}:{};
  }
  function timing(){
    const {fps}=read();
    return Object.fromEntries(times.map(k=>[k,get(k).valueAsNumber/fps]));
  }
  function range(){
    const {clip}=read(),target=val('target');
    const cmd={op:'motion-range',clip,...source(),...timing(),copy:!!target,targetClip:val('destination'),
      target:target==='*'?undefined:target,resize:checked('resize'),reverse:checked('reverse'),
      fit:checked('fit'),mirror:checked('mirror'),replace:checked('replace')};
    return submit(cmd,true);
  }
  function applyCurve(){
    const {clip}=read(),{from,to}=timing(),curve=curveField(get('curve'));
    if(!curve)return status('输入曲线名称或 4 个控制坐标');
    return submit({op:'motion-range',clip,from,to,end:to,...source(),curve});
  }
  let clipboard;
  get('copy-curve').onclick=()=>{
    clipboard=val('curve');
    if(!clipboard)return;
    get('paste-curve').disabled=false;status('已复制曲线 '+clipboard);
  };
  get('paste-curve').onclick=()=>{get('curve').value=clipboard;applyCurve();};
  get('apply-curve').onclick=applyCurve;
  get('run').onclick=range;
  get('full').onclick=()=>{clear();full();};
  get('clear').onclick=clear;
  get('destination').onchange=list;
  get('target').onchange=list;
  get('resize').onchange=()=>{if(checked('resize'))clear();};
  return {interval,full,list};
}
