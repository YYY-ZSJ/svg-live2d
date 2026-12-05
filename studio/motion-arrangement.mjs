import {element} from './svg-dom.mjs';
import {timelineOwner} from './motion-owner.mjs';
import {shiftKeys} from './motion-key-shift.mjs';

const left=67,right=350,rowHeight=23,top=23;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const rounded=x=>Number(x.toFixed(6));
const keyId=(name,time)=>JSON.stringify([name,time]);
const textNode=(x,y,text,size=9)=>{const n=element('text',{x,y,'font-size':size,fill:'currentColor','pointer-events':'none'});n.textContent=text;return n;};

export function mountArrangement({host,model,dispatch,notify,onKey,onLayer}){
  host.innerHTML='<details><summary>时间轴编排</summary><label>时间轴<select data-arr="owner"></select></label>'+
    '<label>新事件名称<input data-arr="name"></label><div data-arr="chart"></div><output data-arr="status"></output></details>';
  const el=k=>host.querySelector('[data-arr="'+k+'"]'),pane=host.firstElementChild,owner=el('owner'),status=el('status');
  const svg=element('svg',{'aria-label':'动作编排时间轴','data-arr':'svg',tabindex:0});
  svg.style.cssText='display:block;width:100%;touch-action:none;user-select:none';el('chart').append(svg);
  let selected=new Map(),drag=null,observedOwner;
  function state(){
    const m=model(),clip=owner.value||undefined,a=timelineOwner(m,clip).owner;
    const lanes=[{type:'events',label:'事件'},...Object.keys(a.tracks).map(id=>({type:'track',id,label:id})),
      ...(clip?[]:(a.layers??[]).map(l=>({type:'layer',id:l.id,label:l.id})))];
    return {m,a,clip,lanes};
  }
  const xp=(t,d)=>left+(right-left)*t/d;
  const timeAt=(x,d)=>rounded(clamp((x-left)/(right-left),0,1)*d);
  const point=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  function paint(s,proposal){
    const {a,lanes}=s,d=a.duration,height=top+rowHeight*lanes.length+4,nodes=[];
    svg.setAttribute('viewBox','0 0 360 '+height);nodes.push(textNode(left,11,'0 s'),textNode(right-24,11,d+' s'));
    lanes.forEach((lane,i)=>{
      const y=top+i*rowHeight;
      nodes.push(element('rect',{x:left,y:y-9,width:right-left,height:19,rx:3,fill:i%2?'#eef2f3':'#e1e9ea','data-arr-lane':i}),
        textNode(2,y+3,lane.label.length>10?lane.label.slice(0,9)+'…':lane.label));
      if(lane.type==='events')for(const ev of a.events??[]){
        const t=proposal?.event?.id===ev.id?proposal.event.time:ev.time,cx=xp(t,d);
        const mark=element('path',{d:'M'+cx+' '+(y-7)+'l5 7 -5 7 -5 -7Z',fill:'#ab652e','data-arr-event':ev.id,role:'button','aria-label':ev.name+' '+t+' s'});
        nodes.push(mark);
      }
      if(lane.type==='track')for(const [t] of a.tracks[lane.id]){
        const id=keyId(lane.id,t),v=proposal?.dt!==undefined&&selected.has(id)?t+proposal.dt:t;
        nodes.push(element('circle',{cx:xp(v,d),cy:y,r:4,fill:selected.has(id)?'#ecb84b':'#408989',stroke:'#275650','data-arr-key':lane.id,'data-arr-time':t,
          role:'button','aria-pressed':String(selected.has(id)),'aria-label':lane.id+' '+t+' s'}));
      }
      if(lane.type==='layer'){
        const l=a.layers.find(l=>l.id===lane.id),item=proposal?.layer?.id===l.id?proposal.layer:l,x=xp(item.start,d);
        nodes.push(element('rect',{x,y:y-8,width:xp(item.end,d)-x,height:16,rx:3,fill:l.enabled?'#607d9d':'#82898b','data-arr-layer':l.id,role:'button','aria-label':l.id+' '+item.start+'–'+item.end+' s'}));
        if(proposal?.reorder===l.id)nodes.push(element('line',{x1:left,x2:right,y1:y+10,y2:y+10,stroke:'#a46822','stroke-width':2}));
      }
    });svg.replaceChildren(...nodes);
  }
  function refresh(){
    if(!pane.open)return;
    const before=owner.value,opts=[['','主时间轴'],...(model().animation.clips??[]).map(c=>[c.id,c.label??c.id])];
    owner.replaceChildren(...opts.map(([id,label])=>new Option(label,id)));if(opts.some(([id])=>id===before))owner.value=before;
    const s=state();if(observedOwner!==s.clip){selected.clear();observedOwner=s.clip;}
    for(const [id,k] of selected)if(!s.a.tracks[k.name]?.some(p=>p[0]===k.time))selected.delete(id);
    paint(s);status.textContent='Ctrl 点选多帧后可一起拖动。双击事件行添加标记，横拖片段调整起点，上下拖动调整混合顺序。';
  }
  pane.ontoggle=refresh;owner.onchange=refresh;
  svg.ondblclick=async e=>{
    if(e.target.dataset.arrLane!=='0')return;
    const s=state();let n=1;while(s.a.events?.some(e=>e.id==='event_'+n))n++;
    try{await dispatch({op:'motion-event',clip:s.clip,id:'event_'+n,name:el('name').value.trim()||'事件 '+n,
      time:timeAt(point(e).x,s.a.duration),expectRevision:s.m.revision});}catch(error){notify(error.message);}
  };
  svg.onpointerdown=e=>{
    const d=e.target.dataset,s=state();if(e.button!==0||!(d.arrKey||d.arrEvent||d.arrLayer))return;
    if(d.arrKey){
      const k={name:d.arrKey,time:Number(d.arrTime)},id=keyId(k.name,k.time);
      if(e.ctrlKey||e.metaKey||e.shiftKey){if(selected.delete(id)){paint(s);return;}selected.set(id,k);}
      else if(!selected.has(id))selected=new Map([[id,k]]);
    }
    e.preventDefault();svg.focus({preventScroll:true});svg.setPointerCapture(e.pointerId);
    drag={s,revision:s.m.revision,x:e.clientX,y:e.clientY,start:point(e),pointer:e.pointerId,key:d.arrKey,time:Number(d.arrTime),event:d.arrEvent,layer:d.arrLayer};paint(s);
  };
  function candidate(g,p){
    const {s}=g,d=s.a.duration,delta=rounded((p.x-g.start.x)*d/(right-left));
    if(g.key){
      const items=[...selected.values()],min=Math.min(...items.map(k=>k.time)),max=Math.max(...items.map(k=>k.time)),dt=clamp(delta,-min,d-max);
      const tracks=new Set(items.map(k=>k.name));
      for(const name of tracks)shiftKeys(s.a.tracks[name],items.filter(k=>k.name===name).map(k=>k.time),dt,0,{...s.m.rig.parameters[name],duration:d});
      return {dt,command:dt!==0&&{op:'motion-keys-shift',clip:s.clip,items,dt}};
    }
    if(g.event){
      const ev=s.a.events.find(v=>v.id===g.event),time=clamp(rounded(ev.time+delta),0,d);
      return {event:{id:ev.id,time},command:time!==ev.time&&{op:'motion-event',clip:s.clip,id:ev.id,time}};
    }
    const layers=s.a.layers,l=layers.find(v=>v.id===g.layer),dt=clamp(delta,-l.start,d-l.end),layer={id:l.id,start:l.start+dt,end:l.end+dt};
    const lane=s.lanes[clamp(Math.round((p.y-top)/rowHeight),0,s.lanes.length-1)],to=lane.type==='layer'?layers.findIndex(v=>v.id===lane.id):layers.indexOf(l);
    const commands=[];if(dt)commands.push({op:'motion-layer',...layer});if(to!==layers.indexOf(l))commands.push({op:'motion-layer-move',id:l.id,to});
    return {layer,reorder:lane.type==='layer'?lane.id:null,command:commands.length?{op:'batch',commands}:null};
  }
  svg.onpointermove=e=>{
    if(!drag||e.pointerId!==drag.pointer)return;
    if(!drag.changed&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<2)return;drag.changed=true;
    try{drag.proposal=candidate(drag,point(e));drag.error=null;paint(drag.s,drag.proposal);status.textContent=drag.key?'平移 '+drag.proposal.dt+' s':drag.event?drag.proposal.event.time+' s':drag.proposal.layer.start+'–'+drag.proposal.layer.end+' s';}
    catch(error){drag.proposal=null;drag.error=error.message;status.textContent=error.message;}
  };
  const release=()=>{const g=drag;drag=null;if(g&&svg.hasPointerCapture(g.pointer))svg.releasePointerCapture(g.pointer);return g;};
  svg.onpointerup=async e=>{
    if(!drag||e.pointerId!==drag.pointer)return;
    svg.onpointermove(e);const g=release(),p=g.proposal;
    try{
      if(g.error)throw Error(g.error);
      if(p?.command){
        const items=[...selected.values()];await dispatch({...p.command,expectRevision:g.revision});
        if(g.key)selected=new Map(items.map(k=>{const time=clamp(k.time+p.dt,0,g.s.a.duration);return [keyId(k.name,time),{...k,time}];}));
      }else if(!g.changed&&g.key)onKey(g.s.clip,g.key,g.time);
      else if(!g.changed&&g.layer)onLayer(g.layer);
    }catch(error){notify(error.message);}refresh();
  };
  svg.onpointercancel=()=>{release();refresh();};
  svg.onkeydown=e=>{if(e.key==='Escape'&&drag){e.preventDefault();release();refresh();}};
  return refresh;
}
