import {handles} from './value-curve.mjs';
export {handles};
import {element} from './svg-dom.mjs';
import {shiftKeys} from './motion-key-shift.mjs';
import {parameterTrack} from './parameter-cycle.mjs';

const box={left:34,right:310,top:13,bottom:128};
const clip01=x=>Math.max(0,Math.min(1,x));
const rounded=x=>Number(x.toFixed(6));
function chart(state) {
  const {left,right,top,bottom}=box,{min,max,duration}=state;
  return {x:t=>left+(right-left)*t/duration,y:v=>bottom-(bottom-top)*(v-min)/(max-min),
    time:x=>rounded(clip01((x-left)/(right-left))*duration),value:y=>rounded(min+(max-min)*clip01((bottom-y)/(bottom-top)))};
}
function loopTrace(state,chart){
  let d='',prior;
  for(let x=box.left;x<=box.right;x+=.5){
    const v=parameterTrack(state,state.keys,chart.time(x));
    const jump=prior==null||Math.abs(prior-v)>(state.max-state.min)/2;
    d+=(jump?'M':'L')+x+' '+chart.y(v);prior=v;
  }
  return d;
}
function geometry(state,selected) {
  const {x,y}=chart(state),keys=state.keys,knots=keys.map(([t,v])=>[x(t),y(v)]),tangents=[];
  if(!knots.length)return {d:'',knots,tangents};
  let d='M'+box.left+' '+knots[0][1]+'L'+knots[0].join(' ');
  for(let i=0;i<keys.length-1;i++){
    const [x0,y0]=knots[i],[x1,y1]=knots[i+1],curve=handles(keys[i][2]);
    if(!curve){d+=keys[i][2]==='inverseStep'?'V'+y1+'H'+x1:'H'+x1+'V'+y1;continue;}
    const points=[0,2].map(k=>[x0+curve[k]*(x1-x0),y0+curve[k+1]*(y1-y0)]);
    d+='C'+[...points.flat(),x1,y1].join(' ');
    if(i===selected&&y0!==y1)for(let k=0;k<2;k++)tangents.push({point:points[k],anchor:knots[i+k],index:k});
  }
  return {d:state.repeat?loopTrace(state,chart(state)):d+'H'+box.right,knots,tangents};
}

function paint(svg,state,selected,chosen) {
  const {left,right,top,bottom}=box,{d,knots,tangents}=geometry(state,selected);
  const parts=[element('path',{d:'M'+left+' '+top+'V'+bottom+'H'+right,fill:'none',stroke:'#84939c'})];
  function label(x,y,text,anchor){
    const n=element('text',{x,y,'text-anchor':anchor,'font-size':10,fill:'currentColor'});n.textContent=text;parts.push(n);
  }
  label(left-3,top+3,state.max,'end');label(left-3,bottom,state.min,'end');
  label(left,bottom+15,'0 s','start');label(right,bottom+15,state.duration+' s','end');
  parts.push(element('path',{d,fill:'none',stroke:'#399aaa','stroke-width':2,'data-curve':'trace'}));
  for(const {point:[x,y],anchor,index} of tangents){
    parts.push(element('line',{x1:anchor[0],y1:anchor[1],x2:x,y2:y,stroke:'#b8833f','stroke-dasharray':'3 2'}));
    parts.push(element('rect',{x:x-4,y:y-4,width:8,height:8,rx:1,fill:'#f3ab52',stroke:'#704b27',
      'data-curve-handle':index,role:'button','aria-label':(index?'末端':'起点')+'贝塞尔控制点'}));
  }
  knots.forEach(([cx,cy],i)=>{
    const active=chosen.has(state.keys[i][0]);
    parts.push(element('circle',{cx,cy,r:active?5:4,fill:active?'#f9e19c':'#74b6bb',stroke:'#1b6069','aria-pressed':String(active),
      'data-curve-key':i,tabindex:0,role:'button','aria-label':state.keys[i][0]+' 秒，值 '+state.keys[i][1]}));
  });
  svg.replaceChildren(...parts);
}

// Equal slopes in real time/value units. Neighbouring keys need not have equal spacing.
export function linkedHandle(keys,i,handle){
  const k=handle?i+1:i-1;
  if(k<0||k+1>=keys.length)return;
  const [a,u,h]=keys[i],[b,v]=keys[i+1],[c,p,curve]=keys[k],[d,q]=keys[k+1],other=handles(curve);
  if(!other||q===p)return;
  const x=handle?1-h[2]:h[0],y=handle?1-h[3]:h[1];
  const dx=x*(b-a),dy=y*(v-u),factor=dx?Math.min(1,(d-c)/dx):1;
  const pair=[rounded(factor*dx/(d-c)),rounded(factor*dy/(q-p))];
  const result=[...other];
  if(handle)result.splice(0,2,...pair);
  else result.splice(2,2,...pair.map(n=>rounded(1-n)));
  return [k,[c,p,result]];
}

function dragResult(drag,point) {
  const {start,index,handle}=drag,{x,y,time,value}=chart(start),keys=start.keys.map(k=>[...k]);
  const [t,v,curve]=keys[index],p={time:t,value:v},base={op:'motion-key',name:start.name,clip:start.clip};
  if(handle===null){
    let dt=time(point.x)-t,dv=value(point.y)-v;
    for(const [kt,kv] of keys)if(drag.chosen.has(kt)){
      dt=Math.max(-kt,Math.min(start.duration-kt,dt));dv=Math.max(start.min-kv,Math.min(start.max-kv,dv));
    }
    const moved=shiftKeys(keys,[...drag.chosen],dt,dv,start),anchor=moved.moved.get(t);
    const items=[...drag.chosen].map(time=>({name:start.name,time}));
    return {keys:moved.keys,selected:moved.keys.findIndex(k=>k[0]===anchor),chosen:new Set(moved.moved.values()),
      commands:dt===0&&dv===0?[]:[{op:'motion-keys-shift',clip:start.clip,items,dt,dv}]};
  }
  const [end,next]=keys[index+1],h=[...handles(curve)],j=2*handle;
  h[j]=rounded(clip01((point.x-x(t))/(x(end)-x(t))));h[j+1]=rounded((point.y-y(v))/(y(next)-y(v)));
  keys[index]=[t,v,h];
  const commands=[{...base,...p,curve:h}];
  const linked=drag.linked&&linkedHandle(keys,index,handle);
  if(linked){
    const [i,key]=linked;keys[i]=key;
    commands.push({...base,time:key[0],value:key[1],curve:key[2]});
  }
  return {keys,selected:index,chosen:drag.chosen,commands};
}

export function mountMotionGraph({host,read,dispatch,notify,onSelect}) {
  const svg=element('svg',{viewBox:'0 0 320 150',tabindex:0,'aria-label':'参数曲线编辑器','data-curve':'graph'});
  svg.style.cssText='display:block;width:100%;touch-action:none;user-select:none;cursor:crosshair';
  const readout=document.createElement('output');readout.setAttribute('data-curve','status');host.append(svg,readout);
  const label=document.createElement('label'),linked=document.createElement('input');
  linked.type='checkbox';label.append(linked,'联动相邻切线');host.append(label);
  let time=null,drag=null,owner=null,chosen=new Set();
  function refresh(){
    const s=read();if(!s){svg.replaceChildren();readout.textContent='';return;}
    const id=JSON.stringify([s.clip,s.name]);if(owner!==id){owner=id;time=null;chosen.clear();}
    const times=new Set(s.keys.map(k=>k[0]));chosen=new Set([...chosen].filter(t=>times.has(t)));
    const found=s.keys.findIndex(k=>k[0]===time),i=found>=0?found:0;time=s.keys[i]?.[0]??null;
    if(!chosen.size&&time!==null)chosen.add(time);
    paint(svg,s,i,chosen);readout.textContent=s.keys.length?'已选 '+chosen.size+' 帧。Ctrl 点选，Shift 连选；拖动圆点平移，方点调整切线。':'这条轨道还没有关键帧。';
  }
  function choose(t,selection=new Set([t])){time=t;chosen=selection;refresh();}
  function reset(){if(drag&&svg.hasPointerCapture(drag.pointer))svg.releasePointerCapture(drag.pointer);drag=null;refresh();}
  svg.onpointerdown=e=>{
    const marker=e.target.closest('[data-curve-key],[data-curve-handle]'),s=read();if(!marker||!s||e.button!==0)return;
    const handle=marker.hasAttribute('data-curve-handle')?Number(marker.dataset.curveHandle):null;
    const index=handle===null?Number(marker.dataset.curveKey):s.keys.findIndex(k=>k[0]===time);
    if(index<0)return;
    e.preventDefault();svg.focus({preventScroll:true});
    const target=s.keys[index][0],multi=e.ctrlKey||e.metaKey||e.shiftKey;
    if(handle===null){
      if(e.shiftKey&&time!==null)for(const [t] of s.keys){if(t>=Math.min(time,target)&&t<=Math.max(time,target))chosen.add(t);}
      else if(e.ctrlKey||e.metaKey){
        if(chosen.has(target)&&chosen.size>1){chosen.delete(target);choose([...chosen].at(-1),chosen);return;}chosen.add(target);
      }else if(!chosen.has(target))chosen=new Set([target]);
    }
    svg.setPointerCapture(e.pointerId);time=target;
    drag={start:s,index,handle,linked:linked.checked,pointer:e.pointerId,x:e.clientX,y:e.clientY,changed:false,chosen:new Set(chosen),multi};paint(svg,s,index,chosen);
  };
  function move(e) {
    if(!drag||e.pointerId!==drag.pointer)return;
    drag.changed ||= Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>=2;
    if(!drag.changed)return;
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    try{
      const result=dragResult(drag,point);drag.result=result;drag.error=null;paint(svg,{...drag.start,keys:result.keys},result.selected,result.chosen);
      const [t,v]=result.keys[result.selected];readout.textContent=t+' s · '+v;
    }catch(error){drag.result=null;drag.error=error.message;readout.textContent=error.message;}
  }
  svg.onpointermove=move;
  svg.onpointerup=async e=>{
    if(!drag||e.pointerId!==drag.pointer)return;
    move(e);const {start,index,changed,result,error,multi}=drag;reset();
    if(!changed){const k=start.keys[index];choose(k[0],multi?chosen:new Set([k[0]]));onSelect(k);return;}
    if(error){notify(error);return;}if(!result?.commands.length)return;
    try{
      await dispatch({op:'batch',commands:result.commands,expectRevision:start.revision});
      const key=result.keys[result.selected];choose(key[0],result.chosen);onSelect(key);
    }catch(error){notify(error.message);refresh();}
  };
  svg.onpointercancel=reset;
  svg.onkeydown=e=>{
    if(e.key==='Escape'&&drag){e.preventDefault();reset();}
    if(e.key==='Enter'&&e.target.hasAttribute('data-curve-key')){
      const k=read().keys[Number(e.target.dataset.curveKey)];choose(k[0]);onSelect(k);
    }
  };
  refresh();return {refresh,choose};
}
