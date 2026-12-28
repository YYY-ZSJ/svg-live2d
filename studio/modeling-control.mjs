export const channelNames={angle:'旋转角',x:'位置 X',y:'位置 Y',scaleX:'缩放 X',scaleY:'缩放 Y',shear:'剪切角'};

export function defaultRange(channel){
  if(channel.startsWith('scale'))return [.5,1.5];
  return channel==='angle'||channel==='shear'?[-45,45]:[0,100];
}

// Coalesce pointer movement. Leaving the panel must only close this panel's own draft.
export function controlPreview(pane,preview,prepare,time,fail){
  let frame,cancel;
  function reset(){
    cancelAnimationFrame(frame);cancel?.();cancel=null;
  }
  function apply(){
    cancelAnimationFrame(frame);
    try{cancel=preview(prepare(),time()).cancel;}
    catch(e){reset();fail(e);}
  }
  function schedule(){
    cancelAnimationFrame(frame);frame=requestAnimationFrame(apply);
  }
  for(let section=pane.closest('details');section;section=section.parentElement?.closest('details'))
    section.addEventListener('toggle',()=>{if(!section.open)reset();});
  return {apply,schedule,reset};
}
