// The height is a view preference, independent of the document and its undo stack.
export function sheetHeight(panel,bar){
  const style=document.body.style,name='--sheet-user-height';
  let drag;
  function set(px){
    style.setProperty(name,Math.round(px)+'px');
    measure();
  }
  function measure(){
    if(!panel.open||!panel.classList.contains('sheet-wide'))return;
    const h=panel.offsetHeight;
    bar.setAttribute('aria-valuenow',h);
    bar.setAttribute('aria-valuemax',innerHeight);
    bar.setAttribute('aria-valuetext','时间轴高 '+h+' 像素');
  }
  function end(cancel){
    if(!drag)return;
    const {id,prior}=drag;drag=null;
    if(bar.hasPointerCapture(id))bar.releasePointerCapture(id);
    if(cancel)style.setProperty(name,prior);
  }
  bar.onpointerdown=e=>{
    if(e.button!==0||drag)return;
    bar.focus({preventScroll:true});bar.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,y:e.clientY,h:panel.offsetHeight,prior:style.getPropertyValue(name)};
  };
  bar.onpointermove=e=>{if(drag?.id===e.pointerId)set(drag.h+drag.y-e.clientY);};
  bar.onpointerup=bar.onlostpointercapture=e=>{if(e.pointerId===drag?.id)end(false);};
  bar.onpointercancel=()=>end(true);
  bar.ondblclick=()=>style.removeProperty(name);
  bar.onkeydown=e=>{
    const step=e.shiftKey?48:16;
    if(e.key==='Escape')end(true);
    else if(e.key==='ArrowUp'||e.key==='ArrowDown')set(panel.offsetHeight+(e.key==='ArrowUp'?step:-step));
    else if(e.key==='Enter')style.removeProperty(name);
    else return;
    e.preventDefault();e.stopPropagation();
  };
  new ResizeObserver(measure).observe(panel);
}
