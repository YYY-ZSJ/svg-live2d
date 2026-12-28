import {timelineOwner} from './motion-owner.mjs';
import {timelineRows} from './timeline-rows.mjs';
import {refId,keyRef} from './timeline-timing.mjs';
import {boundsOf} from './timeline-gestures.mjs';
import {channelAt,initialPart,components} from './timeline-channel.mjs';
import {fields,keyFields} from './timeline-sheet-fields.mjs';
import {sheetHeight} from './timeline-sheet-height.mjs';
import {sheetKeys} from './timeline-sheet-keys.mjs';
import {sheetActions} from './timeline-sheet-actions.mjs';
import {matchingRows,sheetView} from './timeline-sheet-view.mjs';

export function mountSheetPanel({host,model,dispatch,notify,seek,seekClip,scrub,exportPose}){
  host.innerHTML=fields;
  const panel=host.firstElementChild,get=k=>host.querySelector('[data-'+k+']');
  sheetHeight(panel,get('split'));
  const status=text=>get('status').textContent=text;
  const parts=new Map(),checked=new Set();
  const state={selected:new Map(),checked,expanded:false,time:0,fps:24,clip:''};
  const read=()=>state;
  const fieldRefresh=keyFields(get,model,read,cmd=>submit(cmd),changePart,locate);
  const tools=sheetActions(get,read,{clear,submit,status});
  const view=sheetView(get,read,{select,commit,check,focus,seek:t=>locate(t,true),status});
  const updateButtons=sheetKeys(get,read,{select,submit,status,seek:locate});
  function message(){
    updateButtons();
    const n=state.selected.size,total=state.channels.length;
    const scope=n?n+' 个键':checked.size?checked.size+' 轨':state.filter?'筛选的 '+total+' 轨':'全部轨道';
    const selected=n||checked.size;
    get('all').textContent=state.filter?'匹配 '+total+'/'+state.total:'全部轨道';
    get('run').textContent='应用到'+scope;
    get('run').disabled=!total;
    status(!total?(state.filter?'没有匹配的轨道':'先添加参数键、属性键或事件'):
      (selected?'已选 ':'范围内')+scope+(state.focus?'　·　'+state.focus.row.label:''));
  }
  function locate(t,quick=false){
    if(!Number.isFinite(t))return;
    state.time=Math.max(0,Math.min(state.owner.duration,t));
    try{
      if(quick)scrub(state.time,state.clip);
      else if(state.clip)seekClip(state.clip,state.time);
      else seek(state.time);
      view.showTime(state.time);fieldRefresh();
    }catch(e){status(e.message);}
  }
  function select(group,active){
    state.selected=group;state.active=active;checked.clear();
    if(active){
      state.focus=state.channels.find(c=>c.row.id===active.row);
      tools.interval(boundsOf(group.values()));
      get('resize').checked=false;
      locate(active.time);
    }else{tools.full();fieldRefresh();}
    view.render();
    if(active)view.reveal(active.time);
    message();
  }
  function clear(){
    state.active=undefined;state.selected.clear();checked.clear();view.render();message();
  }
  function check(id,value){
    if(state.selected.size){clear();tools.full();}
    if(value)checked.add(id);else checked.delete(id);
    get('resize').checked=false;
    view.render();message();
  }
  function focus(id){
    if(state.active&&state.active.row!==id)select(new Map());
    state.focus=state.channels.find(c=>c.row.id===id);
    fieldRefresh();view.render();message();
  }
  function changePart(part){
    const id=state.focus.row.id;
    parts.set(id,part);
    state.channels=state.channels.map(c=>c.row.id===id?channelAt(model(),c.row,part):c);
    focus(id);
  }
  async function commit(commands,revision,time){
    const clip=state.clip;
    await submit({op:'batch',commands:commands.map(c=>({...c,clip})),expectRevision:revision},false,time);
  }
  async function submit(cmd,reset=false,t=state.time){
    try{
      await dispatch(cmd);
      if(reset){clear();tools.full();}
      if(panel.open)locate(t);
      status('已写入，可一次撤销');return true;
    }catch(e){status(e.message);notify(e.message);}
  }
  function channels(rows){
    return rows.map(row=>{
      const p=parts.get(row.id);
      const part=p==null||p>=components(row).length?initialPart(row):p;
      parts.set(row.id,part);
      return channelAt(model(),row,part);
    });
  }
  function refresh(){
    if(!panel.open)return;
    const m=model(),clips=m.animation.clips??[],prior=state.focus?.row.id;
    const chosen=get('clip').value;
    const clip=clips.some(c=>c.id===chosen)?chosen:'';
    const changed=m!==state.model||clip!==state.clip;
    const destination=changed?clip:get('destination').value;
    for(const [name,id] of [['clip',clip],['destination',destination]]){
      get(name).replaceChildren(new Option('主时间轴',''),...clips.map(c=>new Option(c.label??c.id,c.id,false,id===c.id)));
    }
    if(changed){
      get('filter').value='';parts.clear();checked.clear();state.selected.clear();state.active=undefined;
      state.time=clip?0:exportPose().time;
      get('target').value='';get('resize').checked=false;
    }
    state.model=m;state.clip=clip;state.owner=timelineOwner(m,clip).owner;
    state.time=Math.min(state.time,state.owner.duration);
    const all=timelineRows(state.owner);
    state.total=all.length;state.filter=get('filter').value.trim();
    const rows=matchingRows(all,state.filter);
    state.channels=channels(rows);
    state.focus=state.channels.find(c=>c.row.id===prior)??state.channels[0];
    for(const id of checked)if(!rows.some(r=>r.id===id))checked.delete(id);
    if(state.selected.size){
      const keep=new Map();
      for(const row of rows)for(const k of row.keys){
        const item=keyRef(row,k),id=refId(item);
        if(state.selected.has(id))keep.set(id,item);
      }
      state.selected=keep;
      if(state.active&&!keep.has(refId(state.active)))state.active=undefined;
      if(!keep.size)tools.full();
    }
    if(changed||!get('to').value)tools.full();
    tools.list();fieldRefresh();view.render();message();
  }
  function expand(on){
    state.expanded=on;panel.classList.toggle('sheet-wide',on);
    get('wide').textContent=on?'收起工作区':'展开工作区';
    get('wide').setAttribute('aria-expanded',on);view.render();
  }
  panel.ontoggle=()=>{
    if(panel.open)refresh();
    else {expand(false);if(state.clip)seek(exportPose().time);}
  };
  get('filter').oninput=()=>{
    state.selected.clear();checked.clear();state.active=undefined;
    get('rows').scrollTop=0;
    refresh();tools.full();
  };
  get('clip').onchange=()=>{refresh();locate(state.clip?0:exportPose().time);};
  get('wide').onclick=()=>expand(!state.expanded);
  get('all').onclick=()=>{
    const all=checked.size!==state.channels.length;
    clear();if(all)state.channels.forEach(c=>checked.add(c.row.id));
    tools.full();view.render();message();
  };
  get('fps').onchange=()=>{
    const n=get('fps').valueAsNumber;
    if(n>=1&&n<=240)state.fps=n;else get('fps').value=state.fps;
    if(state.selected.size)tools.interval(boundsOf(state.selected.values()));else tools.full();
    fieldRefresh();view.render();
  };
  refresh.toggleSheet=()=>{
    if(panel.open&&state.expanded){panel.open=false;return;}
    panel.open=true;expand(true);
  };
  refresh.frameRate=()=>state.fps;
  refresh.autoKey=(name,value)=>{
    if(!panel.open||!get('auto').checked)return null;
    return {op:'motion-key',name,value,time:state.clip?state.time:exportPose().time,clip:state.clip};
  };
  refresh.observe=()=>{
    if(!panel.open||state.clip||!state.owner)return;
    const t=exportPose().time;
    if(t===state.time)return;
    state.time=t;view.showTime(t);fieldRefresh();
  };
  return refresh;
}
