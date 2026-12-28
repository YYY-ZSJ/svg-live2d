import {element} from './svg-dom.mjs';
import {drawPlot,timeAxis} from './timeline-plot.mjs';
import {sheetGestures} from './timeline-gestures.mjs';

const labels={events:'事件',param:'参数',partner:'联动',effect:'效果',deform:'修形',constraint:'约束',material:'材质',
  bone:'骨',spring:'惯性',final:'烘焙',projection:'投影',tint:'双色',path:'路径',bounds:'边界',order:'绘序',slot:'附件'};
export function matchingRows(rows,query){
  if(!query)return rows;
  const words=query.toLowerCase().split(/\s+/);
  return rows.filter(row=>{
    const text=[labels[row.type],row.id,row.label,row.target,row.channel].join(' ').toLowerCase();
    return words.every(w=>text.includes(w));
  });
}
export function sheetView(get,read,actions){
  const plot=get('plot'),header=get('ruler'),box=get('rows'),names=get('labels');
  plot.addEventListener('pointerover',e=>{
    const mark=e.target.closest('[data-key]');
    if(!mark||mark.firstChild)return;
    const tip=element('title');
    tip.textContent=mark.getAttribute('aria-label');
    mark.append(tip);
  });
  const playhead=element('line',{stroke:'#e75621','stroke-width':1.3,opacity:.8,y1:0,y2:'100%','pointer-events':'none'});
  let clock,chart,labelWidth,bands=[],viewWidth;
  function paint(){
    if(chart&&box.clientWidth)bands=chart.update(box.scrollTop,box.scrollLeft,
      Math.max(1,box.clientWidth-labelWidth),box.clientHeight);
  }
  box.addEventListener('scroll',paint);
  function showTime(t){
    if(!clock)return;
    const x=clock.x(t);
    playhead.setAttribute('x1',x);playhead.setAttribute('x2',x);
  }
  const reset=sheetGestures(plot,{...actions,read(){
    const {model,selected,active,channels}=read();
    return {clock,bands,channels,revision:model.revision,selected,active,linked:get('link').checked};
  }});
  function rowLabel({channel,height}){
    const {row}=channel,node=document.createElement('div');
    node.style.height=height+'px';
    const check=document.createElement('input');
    check.type='checkbox';check.value=row.id;check.checked=read().checked.has(row.id);
    check.setAttribute('aria-label','选择 '+row.label);
    check.onchange=()=>actions.check(row.id,check.checked);
    const link=document.createElement('button'),type=labels[row.type];
    link.textContent=(type?type+' · ':'')+row.label;
    link.title=link.textContent+' · '+row.keys.length+' 键';
    link.onclick=()=>actions.focus(row.id);
    if(read().focus===channel)node.className='active';
    node.append(check,link);return node;
  }
  function render(){
    if(!box.clientWidth||!read().owner)return;
    reset();
    const {channels,owner,expanded,selected,active,time,fps}=read();
    viewWidth=box.clientWidth;
    labelWidth=expanded?Math.min(190,Math.round(viewWidth*.28)):91;
    const fit=Math.max(126,viewWidth-labelWidth),zoom=get('zoom').value;
    const width=zoom==='frame'?Math.max(fit,Math.ceil(owner.duration*fps*18)+20):fit*Number(zoom);
    get('grid').style.gridTemplateColumns=labelWidth+'px '+width+'px';
    clock=timeAxis(owner.duration,width,fps);
    chart=drawPlot(plot,header,channels,clock,selected,active,expanded);
    names.replaceChildren(...chart.bands.map(rowLabel));
    showTime(time);plot.append(playhead);paint();
    if(!chart.bands.length)actions.status(read().filter?'没有匹配的轨道':'先添加一个参数键、属性键或事件。');
  }
  function reveal(t){
    if(!clock)return;
    const x=clock.x(t),w=box.clientWidth-labelWidth;
    if(x<box.scrollLeft+6||x>box.scrollLeft+w-6){box.scrollLeft=x-w/2;paint();}
  }
  function scrub(e){
    const t=clock.time(e.clientX-header.getBoundingClientRect().left);
    actions.seek(e.altKey?t:Math.min(clock.duration,Math.round(t*clock.fps)/clock.fps));
  }
  header.onpointerdown=e=>{if(e.button===0){e.preventDefault();plot.focus({preventScroll:true});header.setPointerCapture(e.pointerId);scrub(e);}};
  header.onpointermove=e=>{if(header.hasPointerCapture(e.pointerId))scrub(e);};
  get('zoom').onchange=()=>{
    const focus=clock?.x(read().time)-box.scrollLeft;
    render();
    const w=box.clientWidth-labelWidth;
    box.scrollLeft=clock.x(read().time)-(focus>=0&&focus<w?focus:w/2);
    paint();
  };
  new ResizeObserver(()=>viewWidth===box.clientWidth?paint():render()).observe(box);
  return {render,showTime,reveal};
}
