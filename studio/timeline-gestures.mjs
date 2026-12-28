import {drawDots,nearestDot} from './timeline-density.mjs';
import {element} from './svg-dom.mjs';
import {handles,linkedHandle} from './motion-graph.mjs';
import {defaultEase} from './timeline-rows.mjs';
import {keyRef,refId} from './timeline-timing.mjs';

export function boundsOf(items){
  let from=Infinity,to=-Infinity;
  for(const {time} of items){from=Math.min(from,time);to=Math.max(to,time);}
  return {from,to};
}
const local=(svg,e)=>new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
const extend=e=>e.ctrlKey||e.metaKey||e.shiftKey;
function segment(active,handle,p,linked){
  const {index,channel}=active,{row}=channel;
  const a=active,b=active.end;
  const keys=channel.keys.map(([t,v,c])=>[t,v,c??defaultEase(row)]);
  const curve=[...handles(keys[index][2])];
  const fraction=Math.min(1,Math.max(0,(p.x-a.x)/(b.x-a.x)));
  curve[2*handle]=fraction;curve[2*handle+1]=(p.y-a.y)/(b.y-a.y);
  keys[index][2]=curve;
  const changes=[[index,keys[index]]],neighbor=linked&&linkedHandle(keys,index,handle);
  if(neighbor)changes.push(neighbor);
  const commands=changes.map(([, [t,,curve]])=>({op:'motion-range',rows:[row.id],from:t,to:t,end:t,curve}));
  return {commands,curve,x:a.x+(b.x-a.x)*fraction,y:p.y};
}

function region(points,a,b){
  const left=Math.min(a.x,b.x)-.1,right=Math.max(a.x,b.x)+.1;
  const top=Math.min(a.y,b.y)-.1,bottom=Math.max(a.y,b.y)+.1;
  return points.filter(p=>p.x>=left&&p.x<=right&&p.y>=top&&p.y<=bottom);
}
// Off-screen rows need not be mounted for a Shift selection. Same-time
// events on one row still have stable independent identities and order.
function includeSpan(chosen,channels,a,b){
  const i=channels.findIndex(c=>c.row.id===a.row),j=channels.findIndex(c=>c.row.id===b.row);
  if(i<0||j<0)return;
  const {from,to}=boundsOf([a,b]);
  for(const {row} of channels.slice(Math.min(i,j),Math.max(i,j)+1)){
    const refs=row.keys.map(k=>keyRef(row,k));
    if(i===j){
      const start=refs.findIndex(r=>refId(r)===refId(a)),end=refs.findIndex(r=>refId(r)===refId(b));
      if(start<0||end<0)return;
      for(const ref of refs.slice(Math.min(start,end),Math.max(start,end)+1))chosen.set(refId(ref),ref);
    }else for(const ref of refs)if(ref.time>=from&&ref.time<=to)chosen.set(refId(ref),ref);
  }
}
function hit(points,target){
  const node=target.closest('[data-key]');
  return node?points.find(p=>p.node===node):null;
}
export function sheetGestures(plot,{read,select,seek,commit,status}){
  let drag;
  function reset(){
    if(!drag)return;
    const {pointer,box}=drag;
    drag=null;
    if(plot.hasPointerCapture(pointer))plot.releasePointerCapture(pointer);
    box?.remove();
    plot.querySelector('[data-guide]')?.remove();
  }
  plot.onpointerdown=e=>{
    if(e.button!==0||drag)return;
    e.preventDefault();
    plot.focus({preventScroll:true});
    const s=read(),points=s.bands.flatMap(b=>b.points);
    const selectedId=s.active&&refId(s.active);
    const handle=e.target.closest('[data-handle]');
    const start=local(plot,e),chosen=new Map(s.selected);
    const active=points.find(p=>p.id===selectedId);
    const pick=handle?null:hit(points,e.target)??nearestDot(points,start);
    const extra=extend(e);
    if(pick&&!extra&&!chosen.has(pick.id))chosen.clear();
    if(pick)chosen.set(pick.id,pick.ref);
    if(handle&&!active)return;
    const box=element('rect',{x:start.x,y:start.y,width:0,height:0,stroke:'#007970',fill:'#52d2c3','fill-opacity':.15});
    plot.append(box);
    plot.setPointerCapture(e.pointerId);
    drag={...s,start,box,points,rows:s.bands.map(b=>b.points),pointer:e.pointerId,anchor:s.active,active,pick,extra,chosen,shift:e.shiftKey,side:handle?Number(handle.dataset.handle):null};
  };
  function move(e){
    if(!drag||drag.pointer!==e.pointerId)return;
    const p=local(plot,e),d=drag,{clock,box,chosen,start}=d;
    d.moved||=Math.hypot(start.x-p.x,start.y-p.y)>=3;
    if(!d.moved)return;
    if(d.side!=null){
      d.edit=segment(d.active,d.side,p,d.linked);
      const {curve,x,y}=d.edit;
      box.setAttribute('x',x-6);box.setAttribute('y',y-6);box.setAttribute('width',12);box.setAttribute('height',12);
      status('切线 '+curve.map(v=>Number(v.toFixed(3))).join('  '));
    }else if(d.pick){
      const frames=(p.x-start.x)*clock.duration/clock.span*clock.fps;
      const dt=(e.altKey?frames:Math.round(frames))/clock.fps;
      const {from,to}=boundsOf(chosen.values());
      d.dt=Math.min(clock.duration-to,Math.max(-from,dt));
      const dx=d.dt*clock.span/clock.duration;
      let guide=plot.querySelector('[data-guide]');
      if(!guide){
        guide=element('g',{'data-guide':'',fill:'#007970',opacity:.72});
        for(const row of d.rows){
          const marks=row.filter(v=>chosen.has(v.id));
          for(const v of drawDots(guide,marks,chosen,-1,'#007970'))guide.append(element('circle',{cx:v.x,cy:v.y,r:5}));
        }
        plot.append(guide);
      }
      guide.setAttribute('transform','translate('+dx+' 0)');
      status('移动 '+chosen.size+' 个键 · '+Number((d.dt*clock.fps).toFixed(3))+' 帧');
    }else{
      const props={x:Math.min(start.x,p.x),y:Math.min(start.y,p.y),width:Math.abs(start.x-p.x),height:Math.abs(start.y-p.y)};
      for(const [name,v] of Object.entries(props))box.setAttribute(name,v);
      d.group=region(d.points,start,p);status('框选 '+d.group.length+' 个键');
    }
  }
  plot.onpointermove=move;
  plot.onpointerup=e=>{
    const d=drag;
    if(!d||d.pointer!==e.pointerId)return;
    move(e);reset();
    const {pick,active,selected,extra,chosen}=d;
    if(d.side!=null){
      if(d.edit)commit(d.edit.commands,d.revision,active.ref.time);
    }else if(d.dt){
      const items=[...chosen.values()],{from,to}=boundsOf(items);
      commit([{op:'motion-range',items,from,to,start:from+d.dt,end:to+d.dt}],d.revision,pick.ref.time+d.dt);
    }else if(pick){
      if(d.shift&&d.anchor)includeSpan(chosen,d.channels,d.anchor,pick.ref);
      else if(extra&&selected.has(pick.id))chosen.delete(pick.id);
      else if(!extra&&!d.moved){chosen.clear();chosen.set(pick.id,pick.ref);}
      select(chosen,chosen.get(pick.id)??[...chosen.values()].at(-1));
    }else if(d.group){
      const group=extra?new Map(selected):new Map();
      for(const p of d.group)group.set(p.id,p.ref);
      select(group,d.group[0]?.ref??[...group.values()].at(-1));
    }else{
      const t=d.clock.time(d.start.x);
      seek(e.altKey?t:Math.min(d.clock.duration,Math.round(t*d.clock.fps)/d.clock.fps));
    }
  };
  plot.onpointercancel=plot.onlostpointercapture=reset;
  plot.onkeydown=e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();reset();select(new Map());}
    if(e.key==='Enter'){
      const p=hit(read().bands.flatMap(b=>b.points),e.target);
      if(p){e.preventDefault();select(new Map([[p.id,p.ref]]),p.ref);}
    }
  };
  return reset;
}
