import {firstEventTime} from './motion-events.mjs';

export function mountEventPanel({host,model,dispatch,notify,seek}) {
  host.innerHTML='<details><summary>时间轴事件</summary><label>所属时间轴<select data-event="owner"></select></label>'+
    '<label>事件<select data-event="existing"></select></label><label>事件 ID<input data-event="id"></label>'+
    '<label>名称<input data-event="name"></label><label>时间 s<input data-event="time" type="number" min="0" step="any"></label>'+
    '<label>事件数据（JSON）<textarea data-event="payload" rows="2"></textarea></label>'+
    '<button data-event="write">保存事件</button> <button data-event="seek">定位事件</button> <button data-event="delete">删除事件</button>'+
    '<p>最近触发的事件</p><ol data-event="hits"></ol><button data-event="clear">清空记录</button></details>';
  const field=id=>host.querySelector('[data-event="'+id+'"]'),owner=field('owner'),existing=field('existing');
  const track=()=>model().animation.clips?.find(c=>c.id===owner.value)??model().animation;
  function options(select,entries){
    const current=select.value;select.replaceChildren(...entries.map(([id,label])=>new Option(label,id)));
    if(entries.some(([id])=>id===current))select.value=current;
  }
  function show(){
    const event=track().events?.find(e=>e.id===existing.value);
    field('id').value=event?.id??'';field('name').value=event?.name??'';field('time').value=event?.time??0;
    field('payload').value=event?.payload==null?'':JSON.stringify(event.payload);
    field('delete').disabled=field('seek').disabled=!event;
  }
  function list(){
    options(existing,[['','新事件'],...(track().events??[]).map(e=>[e.id,e.time+' s · '+e.name])]);show();
  }
  function refresh(){
    options(owner,[['','主时间轴'],...(model().animation.clips??[]).map(c=>[c.id,c.label||c.id])]);list();
  }
  const action=(name,run)=>field(name).onclick=async()=>{try{await run();}catch(error){notify(error.message);}};
  owner.onchange=()=>{existing.value='';list();};existing.onchange=show;
  action('write',async()=>{
    const id=field('id').value.trim(),value=field('payload').value.trim();
    await dispatch({op:'motion-event',clip:owner.value||undefined,id,name:field('name').value.trim()||id,
      time:field('time').valueAsNumber,payload:value?JSON.parse(value):null});
    refresh();existing.value=id;show();
  });
  action('delete',async()=>{await dispatch({op:'motion-event-remove',clip:owner.value||undefined,id:existing.value});refresh();});
  action('seek',()=>seek(firstEventTime(model(),owner.value,existing.value)));
  action('clear',()=>field('hits').replaceChildren());
  window.addEventListener('studio-motion-event',({detail:e})=>{
    const item=document.createElement('li'),list=field('hits');
    item.textContent=e.at.toFixed(3)+' s · '+(e.layer?e.layer+' / ':'')+e.name+(e.direction<0?' ←':'');
    list.prepend(item);if(list.children.length>12)list.lastElementChild.remove();
  });
  refresh();return refresh;
}
