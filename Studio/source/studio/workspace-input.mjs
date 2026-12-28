const fields='input,textarea,select,[role=textbox],[role=combobox],[role=slider],[role=spinbutton],dialog,[aria-modal=true]';
const nativeActivation='button,a[href],summary,[role=button],[role=link]';

export function workspaceShortcut(event,board,layers){
  const path=event.composedPath();
  if(event.defaultPrevented||event.isComposing||event.keyCode===229||event.altKey||
    path.some(n=>n.isContentEditable||n.matches?.(fields)))return null;
  const key=event.key.toLowerCase();
  if(event.ctrlKey||event.metaKey){
    if(key==='z')return event.shiftKey?'redo':'undo';
    if(key==='y'&&!event.shiftKey)return 'redo';
    return null;
  }
  if(key==='escape'&&!event.shiftKey)return 'escape';
  const workspace=path.includes(board)||path.includes(layers)||path[0]===document.body||path[0]===document.documentElement;
  if(!workspace)return null;
  if(key==='f')return event.shiftKey?'frame':'locate';
  if(key==='+'||key==='=')return 'zoomIn';
  if(event.shiftKey)return null;
  if(key==='-')return 'zoomOut';
  if(key==='0')return 'fit';
  if(key==='/'||event.code==='Slash')return 'tools';
  if(key==='h')return 'hand';
  if(key==='t')return 'timeline';
  if(key==='['||(key==='arrowleft'&&path.includes(board)))return 'previous';
  if(key===']'||(key==='arrowright'&&path.includes(board)))return 'next';
  if(key===' '&&!path.some(n=>n.matches?.(nativeActivation)))return 'play';
  return null;
}

export function installWorkspaceKeys({board,layers,actions,onError}){
  board.tabIndex=0;
  board.setAttribute('aria-label','动画画布');
  board.title=actions.locate?'空格播放或暂停 · Esc 取消选区 · 滚轮缩放 · 中键平移 · 0 适应窗口 · Shift+F 聚焦选区 · F 定位所选对象 · T 时间轴 · / 查找工具 · [ 和 ] 切换源控制点':'空格播放或暂停';
  board.addEventListener('pointerdown',e=>{if(e.button===0)board.focus({preventScroll:true});});
  document.addEventListener('keydown',e=>{
    // Disabling a focused button can leave focus on body while a modal is active.
    if(document.querySelector('dialog:modal')||layers.closest('[popover]')?.matches(':popover-open'))return;
    const key=workspaceShortcut(e,board,layers);
    if(!key||!actions[key])return;
    if(e.repeat&&!['next','previous'].includes(key)){e.preventDefault();return;}
    try{
      const result=actions[key]();
      if(result===false)return;
      e.preventDefault();Promise.resolve(result).catch(err=>onError(err.message));
    }catch(err){e.preventDefault();onError(err.message);}
  });
}

export function workspaceIndicator(label){
  let mode='',selection='';
  label.setAttribute('role','status');
  const paint=()=>{
    const text=selection?mode+' · '+selection:mode;
    if(label.textContent!==text)label.textContent=text;
  };
  return {
    mode(name){if(mode!==name){mode=name;paint();}},
    selection(ids,index,point){
      const last=ids.at(-1);
      selection=last?((ids.length>1?ids.length+' 项 · ':'')+last+(point?' · 点 '+index:'')):'未选择';
      label.title=last?ids.join('、')+(point?' · 源控制点 '+index+' ('+point.x+', '+point.y+')':''):'未选择对象';
      paint();
    }
  };
}
