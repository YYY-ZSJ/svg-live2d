import {detailStage} from './stage-detail.mjs';
import {fitted,frameView,panView,visibleFrame,zoomView} from './stage-framing.mjs';

const step=Math.SQRT2;
const icon=(name,hint,d)=>`<button data-view="${name}" title="${hint}" aria-label="${hint.split(' · ')[0]}">
  <svg aria-hidden="true" viewBox="0 0 20 20"><path d="${d}"/></svg></button>`;

function toolbar(header){
  const box=document.createElement('div');
  box.className='stage-navigation';
  box.setAttribute('role','group');box.setAttribute('aria-label','画布导航');
  box.innerHTML=[
    icon('zoomOut','缩小画布 · −','M4 10H16'),
    '<button data-view="fit" aria-label="适应窗口" title="适应窗口 · 0">100%</button>',
    icon('zoomIn','放大画布 · +','M4 10H16 M10 4V16'),
    icon('frame','聚焦所选图层 · Shift+F','M2 7V3H6 M14 3H18V7 M18 13V17H14 M6 17H2V13 M7 7H13V13H7Z'),
    icon('hand','平移工具 · H 切换或按住中键拖动','M6 10V5a1.4 1.4 0 0 1 2.8 0V9 M8.8 8V3a1.4 1.4 0 0 1 2.8 0V9 M11.6 8V4a1.4 1.4 0 0 1 2.8 0V10 M14.4 9V7a1.4 1.4 0 0 1 2.8 0V12Q17 18 11 18Q7 18 5 14L2.5 10Q2 8 4 8.5L6 10'),
    icon('background','切换白底、透明棋盘或深色底 · 只用于查看','M3 3H17V17H3Z M3 10H17 M10 3V17 M3 7L7 3 M3 10L10 3 M10 17L17 10 M13 17L17 13'),
    icon('timeline','跨轨时间轴 · T','M2 4H18 M4 8V17 M2 11H9L11 9L13 11L11 13L9 11 M14 16H18 M8 16H12')
  ].join('');
  header.before(box);
  return name=>box.querySelector('[data-view="'+name+'"]');
}

export function mountViewport({board,header,frame,refresh,crop,timeline,notify,pause}){
  const stage=board.parentElement,get=toolbar(header);
  let view=fitted,hand=false,drag,target=board,mainView;
  const detail=detailStage(board,{switchTo,pause});
  function switchTo(next){
    end(true);moveTool(false);
    if(target===board)mainView=view;
    target=next;view=target===board?mainView:fitted;
    get('frame').disabled=target!==board;
    update();
  }
  function update(){
    target.style.setProperty('--stage-scale',view.scale);
    // Layout offsets let the SVG pixel ownership map snap to its paint origin.
    // A fractional CSS transform would resample the shared triangle edges.
    target.style.setProperty('--stage-x',view.x);
    target.style.setProperty('--stage-y',view.y);
    get('background').setAttribute('aria-pressed',String((target.dataset.paper??'paper')!=='paper'));
    get('fit').textContent=+(view.scale*100).toFixed(1)+'%';
    align();
    if(!drag&&target===board)refresh();
  }
  function align(){
    crop((target===board?view:mainView).scale>1?visibleFrame(stage.getBoundingClientRect(),board.getBoundingClientRect()):null);
  }
  function zoom(factor,e){
    const region=stage.getBoundingClientRect(),b=target.getBoundingClientRect();
    if(!b.width||!b.height)return;
    const dx=e?e.clientX-region.left-region.width/2:0,dy=e?e.clientY-region.top-region.height/2:0;
    view=zoomView(view,b,view.scale*factor,dx,dy);
    update();
  }
  function moveTool(on){
    hand=on;stage.classList.toggle('hand',hand);
    get('hand').setAttribute('aria-pressed',String(hand));
  }
  function end(cancel){
    if(!drag)return;
    const {pointerId,before}=drag;drag=null;
    if(stage.hasPointerCapture(pointerId))stage.releasePointerCapture(pointerId);
    stage.classList.remove('moving');
    if(cancel){view=before;update();}
    else if(target===board)refresh();
  }
  function frameSelection(){
    if(target!==board)return;
    try{
      const bounds=frame();
      view=frameView(view.scale,board.getBoundingClientRect(),stage.getBoundingClientRect(),bounds);
      update();
    }catch(error){notify(error.message);}
  }
  function background(){
    const next=({paper:'checker',checker:'dark',dark:'paper'})[target.dataset.paper??'paper'];
    target.dataset.paper=next;
    get('background').setAttribute('aria-pressed',String(next!=='paper'));
  }
  const actions={
    zoomIn:()=>zoom(step),zoomOut:()=>zoom(1/step),
    fit:()=>{view=fitted;update();},frame:frameSelection,hand:()=>moveTool(!hand),background,timeline
  };
  for(const [key,run] of Object.entries(actions))get(key).onclick=()=>{
    run();board.focus({preventScroll:true});
  };
  moveTool(false);
  stage.addEventListener('wheel',e=>{
    if(e.buttons||drag||e.ctrlKey||e.metaKey||!e.deltaY)return;
    e.preventDefault();
    const unit=e.deltaMode===1?16:e.deltaMode===2?stage.clientHeight:1;
    const turns=Math.min(1,Math.max(-1,-e.deltaY*unit/360));
    zoom(2**turns,e);
  },{passive:false});
  stage.addEventListener('pointerdown',e=>{
    if(drag||detail.owns(e.target)||!(e.button===1||hand&&e.button===0))return;
    e.preventDefault();e.stopPropagation();
    board.focus({preventScroll:true});stage.setPointerCapture(e.pointerId);
    drag={pointerId:e.pointerId,before:view,box:target.getBoundingClientRect(),x:e.clientX,y:e.clientY};
    stage.classList.add('moving');
  },true);
  stage.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.pointerId)return;
    view=panView(drag.before,drag.box,e.clientX-drag.x,e.clientY-drag.y);
    update();
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])
    stage.addEventListener(event,e=>{if(e.pointerId===drag?.pointerId)end(event==='pointercancel');});
  new ResizeObserver(align).observe(stage);
  return {actions,precision:detail.attach,reset(){detail.close();end(true);moveTool(false);actions.fit();},cancel(){
    if(drag){end(true);return true;}
    if(hand){moveTool(false);return true;}
    return detail.close();
  }};
}
