import {loadModel,createInstance} from './web-runtime.mjs';

export function workshopRequest({revision},request){
  const name=request?.reimport?.from;
  if(typeof name!=='string')return request;
  if(!revision||name!==revision.source.name)throw Error('请使用这份练习随附的新稿文件名');
  return {...request,reimport:{...request.reimport,from:revision}};
}

export function workshopPreview(){
  const el=id=>document.getElementById(id);
  const canvas=el('canvas'),range=el('time'),toggle=el('toggle'),marks=el('marks');
  const versions=el('versions').querySelectorAll('button'),zoom=el('focus');
  let region,pausedLayout;
  const focused=()=>zoom.getAttribute('aria-pressed')==='true';
  let actor,playing=false,previous,frame,models={},version;
  // 只保留同一时刻、两个观察范围各一对的原生 SVG，避免切换时反复硬件栅格化。
  const views=new Map();
  const host=view=>view.svg.getRootNode().host;
  function layout(){
    const {x,y,width,height}=canvas.getBoundingClientRect();
    return [x,y,width,height,devicePixelRatio,innerWidth,innerHeight].join('/');
  }
  function releaseViews(){
    if(!views.size)return;
    for(const view of views.values())if(view!==actor)view.dispose();
    views.clear();
    host(actor).inert=false;
    host(actor).style.removeProperty('opacity');
    canvas.removeAttribute('role');
    canvas.removeAttribute('aria-label');
  }
  function compareView(key,replacement,label){
    // 图内没有操作控件。比较时整幅预览只读，避免反复切换 inert 令浏览器重画子树。
    if(!views.has(key)){
      views.set(key,replacement);
      host(replacement).inert=true;
    }
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label',label+(focused()?' · 局部':' · 全图'));
    for(const view of views.values())host(view).style.opacity=view===replacement?'1':'0';
  }
  function display(){
    const t=actor.time;
    range.value=t;
    el('clock').textContent=t.toFixed(2)+' / '+(+range.max).toFixed(2)+' s';
    for(const b of marks.children)b.setAttribute('aria-pressed',Math.abs(t-Number(b.value))<.005);
  }
  function play(enabled){
    if(enabled){releaseViews();pausedLayout=undefined;}
    playing=enabled;
    const label=enabled?'暂停':'播放';
    toggle.setAttribute('aria-label',label);
    toggle.title=label;
    const glyph=enabled?'M6 4h4v16H6zM14 4h4v16h-4z':'M6 3v18l15-9Z';
    toggle.innerHTML='<svg viewBox="0 0 24 24"><path d="'+glyph+'"/></svg>';
    cancelAnimationFrame(frame);
    previous=undefined;
    if(enabled)frame=requestAnimationFrame(tick);
  }
  function tick(now){
    actor.update(Math.min(.1,(now-(previous??now))/1000));
    previous=now;
    display();
    frame=requestAnimationFrame(tick);
  }
  function seek(t){
    const rect=layout();
    if(!playing&&t===actor.time&&rect===pausedLayout)return;
    play(false);
    releaseViews();
    actor.seek(t);
    pausedLayout=rect;
    display();
  }
  function render(model,t){
    const view=createInstance(loadModel(model),{host:canvas,physicsClock:'timeline'});
    try{
      if(focused())view.svg.setAttribute('viewBox',region);
      view.setLoop(true);
      view.seek(t);
      return view;
    }catch(error){view.dispose();throw error;}
  }
  function select(next,t=actor.time){
    play(false);
    const model=models[next],time=Math.min(t,model.animation.duration);
    const compare=models.draft&&next!=='start',key=next+(focused()?'-detail':'');
    const rect=layout();
    if(!compare||actor?.time!==time||pausedLayout!==rect)releaseViews();
    const replacement=views.get(key)??render(model,time);
    if(!views.size)actor?.dispose();
    if(compare)compareView(key,replacement,model.title+' · '+(next==='draft'?'试算':'成稿'));
    actor=replacement;
    pausedLayout=rect;
    version=next;
    range.max=model.animation.duration;
    el('seconds').textContent=(+range.max).toFixed(1)+' s';
    for(const b of versions){
      b.setAttribute('aria-pressed',b.value===version);
      b.disabled=!models[b.value];
    }
    for(const b of marks.children)b.disabled=+b.value>+range.max;
    display();
  }
  function open({start,complete,draft,at,tint,markers,focus}){
    releaseViews();
    zoom.setAttribute('aria-pressed',false);
    zoom.textContent='看局部';
    region=focus.join(' ');
    models={start,complete,draft};
    canvas.style.background=tint;
    marks.replaceChildren();
    for(const [time,name] of markers){
      const b=document.createElement('button'),label=document.createElement('small');
      b.textContent=name;b.value=time;label.textContent=time.toFixed(2)+'s';
      b.append(label);b.onclick=()=>seek(time);marks.append(b);
    }
    select(draft?'draft':'complete',at);
  }
  function change(draft,at){
    releaseViews();
    if(draft){
      models.draft=draft;
      select('draft',at);
    }else{
      delete models.draft;
      if(version==='draft')select('complete');
      for(const b of versions)if(b.value==='draft')b.disabled=true;
    }
  }
  // SVG mesh clips follow the device pixel grid even when playback is paused.
  new ResizeObserver(()=>{
    releaseViews();
    if(actor&&!playing){
      actor.seek(actor.time);
      pausedLayout=layout();
    }
  }).observe(canvas);
  zoom.onclick=()=>{
    const enabled=!focused();
    zoom.setAttribute('aria-pressed',enabled);
    zoom.textContent=enabled?'看全图':'看局部';
    select(version);
  };
  toggle.onclick=()=>play(!playing);
  range.oninput=()=>seek(range.valueAsNumber);
  for(const b of versions)b.onclick=()=>select(b.value);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)play(false);});
  function position(){
    play(false);
    return Math.min(actor.time,models.complete.animation.duration);
  }
  function linkTime(link){
    link.onclick=link.onauxclick=link.oncontextmenu=()=>{
      const path=link.getAttribute('href').split('?')[0];
      link.href=path+'?time='+position();
    };
  }
  return {open,change,position,linkTime};
}
