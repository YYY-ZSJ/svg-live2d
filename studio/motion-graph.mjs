import {element} from './svg-dom.mjs';

const box={left:34,right:310,top:13,bottom:128};
const clip01=x=>Math.max(0,Math.min(1,x));
const rounded=x=>Number(x.toFixed(6));
function handles(curve) {
  if(curve==='step')return null;
  if(Array.isArray(curve))return curve;
  return curve==='linear'?[1/3,1/3,2/3,2/3]:[1/3,0,2/3,1];
}
function chart(state) {
  const {left,right,top,bottom}=box,{min,max,duration}=state;
  return {x:t=>left+(right-left)*t/duration,y:v=>bottom-(bottom-top)*(v-min)/(max-min),
    time:x=>rounded(clip01((x-left)/(right-left))*duration),value:y=>rounded(min+(max-min)*clip01((bottom-y)/(bottom-top)))};
}
function geometry(state,selected) {
  const {x,y}=chart(state),keys=state.keys,knots=keys.map(([t,v])=>[x(t),y(v)]),tangents=[];
  if(!knots.length)return {d:'',knots,tangents};
  let d='M'+box.left+' '+knots[0][1]+'L'+knots[0].join(' ');
  for(let i=0;i<keys.length-1;i++){
    const [x0,y0]=knots[i],[x1,y1]=knots[i+1],curve=handles(keys[i][2]);
    if(!curve){d+='H'+x1+'V'+y1;continue;}
    const points=[0,2].map(k=>[x0+curve[k]*(x1-x0),y0+curve[k+1]*(y1-y0)]);
    d+='C'+[...points.flat(),x1,y1].join(' ');
    if(i===selected&&y0!==y1)for(let k=0;k<2;k++)tangents.push({point:points[k],anchor:knots[i+k],index:k});
  }
  return {d:d+'H'+box.right,knots,tangents};
}

function paint(svg,state,selected) {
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
  knots.forEach(([cx,cy],i)=>parts.push(element('circle',{cx,cy,r:i===selected?5:4,fill:i===selected?'#f9e19c':'#74b6bb',stroke:'#1b6069',
    'data-curve-key':i,tabindex:0,role:'button','aria-label':state.keys[i][0]+' 秒，值 '+state.keys[i][1]})));
  svg.replaceChildren(...parts);
}

function dragResult(drag,point) {
  const {start,index,handle}=drag,{x,y,time,value}=chart(start),keys=start.keys.map(k=>[...k]);
  const [t,v,curve]=keys[index],p={time:t,value:v},base={op:'motion-key',name:start.name,clip:start.clip};
  if(handle===null){
    p.time=time(point.x);p.value=value(point.y);
    if(keys.some((k,i)=>i!==index&&k[0]===p.time))throw Error('目标时间已有关键帧');
    keys[index]=[p.time,p.value,...keys[index].slice(2)];keys.sort((a,b)=>a[0]-b[0]);
    const commands=[];
    if(p.time!==t)commands.push({op:'motion-key-move',name:start.name,clip:start.clip,time:t,to:p.time});
    if(p.value!==v)commands.push({...base,...p});
    return {keys,selected:keys.findIndex(k=>k[0]===p.time),commands};
  }
  const [end,next]=keys[index+1],h=[...handles(curve)],j=2*handle;
  h[j]=rounded(clip01((point.x-x(t))/(x(end)-x(t))));h[j+1]=rounded(clip01((point.y-y(v))/(y(next)-y(v))));
  keys[index]=[t,v,h];
  return {keys,selected:index,commands:[{...base,...p,curve:h}]};
}

export function mountMotionGraph({host,read,dispatch,notify,onSelect}) {
  const svg=element('svg',{viewBox:'0 0 320 150',tabindex:0,'aria-label':'参数曲线编辑器','data-curve':'graph'});
  svg.style.cssText='display:block;width:100%;touch-action:none;user-select:none;cursor:crosshair';
  const readout=document.createElement('output');readout.setAttribute('data-curve','status');host.append(svg,readout);
  let time=null,drag=null;
  function refresh(){
    const s=read();if(!s){svg.replaceChildren();readout.textContent='';return;}
    const found=s.keys.findIndex(k=>k[0]===time),i=found>=0?found:0;time=s.keys[i]?.[0]??null;
    paint(svg,s,i);readout.textContent=s.keys.length?'拖动圆点调整关键帧，拖动方点调整切线。':'这条轨道还没有关键帧。';
  }
  function choose(t){time=t;refresh();}
  function reset(){if(drag&&svg.hasPointerCapture(drag.pointer))svg.releasePointerCapture(drag.pointer);drag=null;refresh();}
  svg.onpointerdown=e=>{
    const marker=e.target.closest('[data-curve-key],[data-curve-handle]'),s=read();if(!marker||!s||e.button!==0)return;
    const handle=marker.hasAttribute('data-curve-handle')?Number(marker.dataset.curveHandle):null;
    const index=handle===null?Number(marker.dataset.curveKey):s.keys.findIndex(k=>k[0]===time);
    if(index<0)return;
    e.preventDefault();svg.focus({preventScroll:true});svg.setPointerCapture(e.pointerId);
    time=s.keys[index][0];drag={start:s,index,handle,pointer:e.pointerId,x:e.clientX,y:e.clientY,changed:false};paint(svg,s,index);
  };
  function move(e) {
    if(!drag||e.pointerId!==drag.pointer)return;
    drag.changed ||= Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>=2;
    if(!drag.changed)return;
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    try{
      const result=dragResult(drag,point);drag.result=result;drag.error=null;paint(svg,{...drag.start,keys:result.keys},result.selected);
      const [t,v]=result.keys[result.selected];readout.textContent=t+' s · '+v;
    }catch(error){drag.result=null;drag.error=error.message;readout.textContent=error.message;}
  }
  svg.onpointermove=move;
  svg.onpointerup=async e=>{
    if(!drag||e.pointerId!==drag.pointer)return;
    move(e);const {start,index,changed,result,error}=drag;reset();
    if(!changed){choose(start.keys[index][0]);onSelect(start.keys[index]);return;}
    if(error){notify(error);return;}if(!result?.commands.length)return;
    try{
      await dispatch({op:'batch',commands:result.commands,expectRevision:start.revision});
      const key=result.keys[result.selected];choose(key[0]);onSelect(key);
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
