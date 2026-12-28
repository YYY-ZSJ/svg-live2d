// The small editor and the stage share the very same SVG, including its
// drag handlers. Returning it to its slot restores the character camera.
export function detailStage(board,{switchTo,pause}){
  const stage=board.parentElement;
  const surface=document.createElement('div'),bar=document.createElement('div');
  surface.className='detail-board';bar.className='detail-bar';
  const title=document.createElement('span'),back=document.createElement('button'),peek=document.createElement('button');
  back.textContent='返回舞台';back.title='返回舞台 · Esc';
  peek.textContent='按住看效果';peek.title='查看整幅角色，松开继续精修';
  bar.append(title,peek,back);
  let active;
  function compare(on){
    stage.classList.toggle('comparing',on);
    peek.setAttribute('aria-pressed',String(on));
  }
  function close(){
    if(!active)return false;
    const {slot,view,button,label}=active;active=null;
    compare(false);slot.replaceWith(view);
    button.textContent='展开'+label;button.setAttribute('aria-expanded','false');
    surface.remove();bar.remove();stage.classList.remove('refining');
    switchTo(board);return true;
  }
  surface.addEventListener('pointerdown',()=>board.focus({preventScroll:true}),true);
  back.onclick=()=>{close();board.focus({preventScroll:true});};
  peek.onpointerdown=e=>{
    if(e.button!==0)return;
    e.preventDefault();peek.setPointerCapture(e.pointerId);compare(true);
  };
  peek.onpointerup=peek.onlostpointercapture=peek.onpointercancel=peek.onblur=()=>compare(false);
  peek.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();compare(true);}};
  peek.onkeyup=()=>compare(false);

  function attach(view,label){
    const slot=document.createElement('div'),button=document.createElement('button');
    button.textContent='展开'+label;button.setAttribute('aria-expanded','false');
    button.className='detail-toggle';view.before(button);
    let ratio=1,name='';
    function sync(){
      surface.style.setProperty('--ratio',ratio);
      title.textContent=name;
    }
    function open(){
      if(active?.view===view){close();return;}
      close();pause();
      active={view,slot,button,label};
      slot.className='detail-slot';
      slot.textContent='正在舞台精修 · 滚轮缩放，中键平移，0 适应窗口';
      view.replaceWith(slot);surface.append(view);sync();
      stage.append(surface,bar);stage.classList.add('refining');
      button.textContent='收起'+label;button.setAttribute('aria-expanded','true');
      switchTo(surface);board.focus({preventScroll:true});
    }
    button.onclick=open;
    new ResizeObserver(()=>{
      if(active?.view===view&&!button.offsetWidth)close();
    }).observe(button);
    return (box,id)=>{
      const changed=name!==id;
      ratio=box[2]/box[3];name=id;
      if(active?.view===view){
        sync();
        if(changed)switchTo(surface);
      }
    };
  }
  return {attach,close,owns:node=>bar.contains(node)};
}

// SVG non-scaling-stroke covers outlines, not circle radii. Keep the hit
// area of an editing point stable at any camera zoom.
export function keepMarkerSize(view,content){
  new ResizeObserver(()=>{
    const group=content();
    if(!group||!view.clientWidth)return;
    const m=group.getScreenCTM(),scale=m&&Math.hypot(m.a,m.b);
    if(scale)for(const node of group.querySelectorAll('circle[data-marker]')){
      node.setAttribute('r',Number(node.dataset.marker)/scale);
    }
  }).observe(view);
}
