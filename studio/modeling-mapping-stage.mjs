import {at,invert,unit} from './geometry.mjs';
import {element} from './svg-dom.mjs';
import {scenePoint,sceneScale,alignBoneOverlay} from './modeling-chain-view.mjs';

export function mappingHandle(box,svg,pause,change){
  const overlay=element('svg',{'aria-label':'映射试摆轴'}),group=element('g');
  overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none';
  const edge={stroke:'#085d65','vector-effect':'non-scaling-stroke'};
  const axis=element('line',{...edge,'stroke-width':3,'stroke-dasharray':'5 3'});
  const handle=element('circle',{...edge,fill:'#d9fff4','fill-opacity':.55,'data-map-handle':'','stroke-width':2.5});
  handle.style.cssText='cursor:grab;pointer-events:all;touch-action:none';
  group.append(axis,handle);overlay.append(group);
  let drag,source;
  function hide(){drag=source=null;overlay.remove();}
  const host=box.parentElement.closest('details');
  function draw(state,row){
    if(box.hidden||!box.open||!host.open||!state||!['x','y'].includes(row?.from)||!row.input.every(Number.isFinite)){
      hide();return;
    }
    const art=svg?.(),board=art?.parentElement?.parentElement;
    if(!board)return;
    if(overlay.parentElement!==board)board.append(overlay);
    overlay.setAttribute('viewBox',art.getAttribute('viewBox'));
    alignBoneOverlay(overlay,group,art);
    const matrix=state.inputSpace==='world'?unit:state.inputFrame,k=row.from==='x'?0:1;
    const p=[state.input.x,state.input.y],point=v=>at(matrix,k?[p[0],v]:[v,p[1]]);
    const [a,b]=row.input.map(point),[x,y]=point(p[k]);
    for(const [name,value] of Object.entries({x1:a[0],y1:a[1],x2:b[0],y2:b[1]}))axis.setAttribute(name,value);
    handle.setAttribute('cx',x);handle.setAttribute('cy',y);handle.setAttribute('r',8*sceneScale(art));
    source={k,value:p[k],inverse:invert(matrix),lo:Math.min(...row.input),hi:Math.max(...row.input)};
  }
  const cursor=(e,s)=>at(s.inverse,scenePoint(svg(),e))[s.k];
  handle.onpointerdown=e=>{
    if(e.button||!source)return;
    e.stopPropagation();e.preventDefault();pause?.();
    drag={...source,id:e.pointerId,start:cursor(e,source)};
    handle.setPointerCapture(e.pointerId);
  };
  handle.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const v=drag.value+cursor(e,drag)-drag.start;
    change(Math.max(drag.lo,Math.min(drag.hi,v)));
  };
  handle.onpointerup=e=>{if(drag?.id===e.pointerId){handle.onpointermove(e);drag=null;}};
  handle.onpointercancel=()=>{if(drag)change(drag.value);drag=null;};
  return {draw,hide};
}
