// A pointermove may represent a whole turn of the stroke. Use the original
// samples or the parent event, never both. All share this event's local frame.
export function brushSamples(view,event){
  const inverse=view.getScreenCTM().inverse();
  const batch=event.type==='pointermove'&&event.getCoalescedEvents?.();
  return (batch?.length?batch:[event]).map(input=>{
    const {x,y}=new DOMPoint(input.clientX,input.clientY).matrixTransform(inverse);
    return {point:[x,y],pressure:input.pressure};
  });
}

// Keep cancellation scoped to the pressed pointer. The host can disappear
// during undo, an item switch, or when leaving the stage.
export function captureEdit(node,e,cancel){
  const {pointerId}=e,events=new AbortController();
  const options={capture:true,signal:events.signal};
  node.setPointerCapture(pointerId);
  function finish(){
    events.abort();
    if(node.hasPointerCapture(pointerId))node.releasePointerCapture(pointerId);
  }
  function abort(event){
    if(event.pointerId!=null&&event.pointerId!==pointerId)return;
    finish();cancel();
  }
  window.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    event.preventDefault();event.stopPropagation();abort(event);
  },options);
  window.addEventListener('blur',abort,{signal:events.signal});
  window.addEventListener('pointercancel',abort,options);
  window.addEventListener('pointerup',event=>{if(!node.isConnected)abort(event);},options);
  node.addEventListener('lostpointercapture',abort,options);
  return finish;
}
