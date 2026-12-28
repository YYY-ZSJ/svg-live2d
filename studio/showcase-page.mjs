import {loadModel,createInstance} from './web-runtime.mjs';

const get=id=>document.getElementById(id);
const {cards,psd,psdPair,camera,film,exercises}=JSON.parse(get('data').textContent);
const colors={角色:'#f7ebdb',绑定:'#e3efec',游戏:'#deeee4',动力:'#e4ebf5'};
const palette={turn:'#e0eee9',expression:'#f1e6ef',veil:'#ebe6f4',garb:'#f8e6df',elbow:'#f4f0e8'};
const tint=c=>palette[c.id]??colors[c.group];
const element=(name,text)=>{const n=document.createElement(name);if(text)n.textContent=text;return n;};
function link(host,label,url,download=false){
  const a=element('a',label);a.href=url;
  if(download)a.download='';
  host.append(a);
  return a;
}
function button(host,label,fn){
  const b=element('button',label);b.type='button';b.onclick=fn;host.append(b);return b;
}

function mount(card,host){
  const actor=createInstance(loadModel(card.model),{host,physicsClock:'timeline'});
  if(card.id==='game')actor.wear(['crimson','steel']);
  actor.setLoop(true);
  actor.seek(card.time);
  return actor;
}

function stage(){
  const area=get('feature'),scrub=get('scrub'),clock=get('clock'),toggle=get('pause');
  let actor,request,last,visible=true,running=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  function time(){
    scrub.value=actor.time;
    clock.textContent=actor.time.toFixed(2)+' / '+(+scrub.max).toFixed(2)+' s';
  }
  function tick(now){
    actor.update(Math.min(.1,(now-(last??now))/1000));
    last=now;time();request=requestAnimationFrame(tick);
  }
  function update(){
    cancelAnimationFrame(request);last=null;
    const title=running?'暂停预演':'继续预演';
    toggle.title=title;toggle.setAttribute('aria-label',title);
    toggle.innerHTML=running?'<svg viewBox="0 0 24 24"><path d="M5 4h5v16H5Zm9 0h5v16h-5Z"/></svg>':
      '<svg viewBox="0 0 24 24"><path d="M6 3v18l15-9Z"/></svg>';
    if(running&&visible&&!document.hidden)request=requestAnimationFrame(tick);
  }
  function display(card){
    actor?.dispose();
    area.style.setProperty('--tint',tint(card));
    get('type').textContent=card.group+'　·　'+card.model.animation.duration+' 秒';
    get('title').textContent=card.title;get('note').textContent=card.detail;
    const open=get('play');
    open.href=card.id+(card.demo?'/demo.html':'/release.html');
    open.textContent=card.demo??'独立播放';
    get('edit').href=card.id+'/editor.html';
    get('preview').setAttribute('aria-label',card.title+'动态预览');
    for(const b of area.querySelectorAll('.tabs button'))b.setAttribute('aria-pressed',b.value===card.id);
    scrub.max=card.model.animation.duration;
    actor=mount(card,get('preview'));time();update();
  }
  for(const c of cards.slice(0,3))button(area.querySelector('.tabs'),c.title,()=>display(c)).value=c.id;
  toggle.onclick=()=>{running=!running;update();};
  scrub.oninput=()=>{running=false;actor.seek(scrub.valueAsNumber);time();update();};
  document.addEventListener('visibilitychange',update);
  new IntersectionObserver(([e])=>{visible=e.isIntersecting;update();}).observe(area);
  display(cards[0]);
  return card=>{display(card);get('edit').focus({preventScroll:true});area.scrollIntoView({block:'start'});};
}

function project(c,preview,observer){
  const root=element('article'),folder=c.id+'/',body=element('div');
  root.dataset.project=c.id;root.style.setProperty('--tint',tint(c));
  const thumb=button(root,null,()=>preview(c)),picture=element('div'),tag=element('span','▶　'+c.model.animation.duration+' s');
  thumb.className='thumbnail';thumb.setAttribute('aria-label','在舞台预演'+c.title);
  picture.className='picture';tag.className='duration';thumb.append(picture,tag);
  const title=element('h3',c.title),actions=element('div'),more=element('div');
  title.append(element('small',c.group));body.className='body';actions.className='row';
  body.append(title,element('p',c.detail),actions,more);root.append(body);
  link(actions,'编辑工程',folder+'editor.html');
  link(actions,'播放',folder+'release.html');
  if(c.demo)link(actions,c.demo,folder+'demo.html');
  const toggle=button(actions,'更多',()=>{
    more.hidden=!more.hidden;toggle.setAttribute('aria-expanded',!more.hidden);
  });
  more.id='files-'+c.id;more.className='links';more.hidden=true;
  toggle.setAttribute('aria-expanded',false);toggle.setAttribute('aria-controls',more.id);
  link(more,'下载工程',folder+'project.svgrig.json',true);
  if(c.starter){
    link(more,'编辑练习稿',folder+'start.html');
    link(more,'下载练习稿',folder+'start.svgrig.json',true);
  }
  if(c.extra)link(more,c.extra[1],folder+c.extra[0],true);
  if(c.sdk){
    link(more,'多实例测试',folder+'index.html');
    link(more,'检查主轴',folder+'player.html');
  }
  if(c.atlas)link(more,'纹理图集',folder+c.id+'.atlas.zip',true);
  get('projects').append(root);observer.observe(picture);
  const query=[c.title,c.group,c.detail,c.model.title,c.id].join(' ').toLowerCase();
  return (group,words)=>!(root.hidden=group!=='全部'&&c.group!==group||words.some(w=>!query.includes(w)));
}

function library(preview){
  const search=get('search'),groups=get('groups'),byId=new Map(cards.map(c=>[c.id,c]));
  const thumbs=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting||!target.clientWidth)continue;
      thumbs.unobserve(target);
      mount(byId.get(target.closest('article').dataset.project),target);
    }
  },{rootMargin:'150px'});
  const filters=cards.map(c=>project(c,preview,thumbs));
  let active='全部';
  function refresh(){
    const words=search.value.toLowerCase().trim().split(/\s+/);
    const n=filters.filter(filter=>filter(active,words)).length;
    for(const b of groups.children)b.setAttribute('aria-pressed',b.textContent===active);
    get('count').textContent=n+' / '+cards.length;get('empty').hidden=n>0;
  }
  for(const label of ['全部',...Object.keys(colors)])button(groups,label,()=>{active=label;refresh();});
  search.oninput=refresh;
  get('reset').onclick=()=>{active='全部';search.value='';refresh();search.focus();};
  refresh();
}

function tools(){
  const files=get('files');
  if(exercises){
    const href='workshop/index.html';
    link(document.querySelector('header nav'),'AI 制作台',href);
    link(document.querySelector('#feature .actions'),'配方试作 ↗',href);
    link(files,'制作与局部返修',href);
    link(files,'录制片段复查','workshop/take-lab.html');
  }
  if(!psd)get('psd').remove();
  if(psdPair){link(files,'原版 PSD','base.psd',true);link(files,'新版 PSD','new.psd',true);}
  if(psd)link(files,'PSD 操作说明','分层PSD.md');
  if(!camera)get('liveHint').textContent='本机协议与识别组件';
  get('filmName').textContent=film.title;
  get('filmInfo').textContent=film.shots+' 幕　·　'+film.frames+' 帧　·　'+film.fps+' 帧/秒';
  for(const ext of film.files){
    const open=location.protocol==='file:'&&['mp4','mov','webm'].includes(ext);
    const label=ext.toUpperCase();
    const a=link(get('formats'),open?label+' ↗':label,'scene/film.'+ext,!open);
    if(open){
      a.target='_blank';a.rel='noopener';
      a.title='打开已保存在 scene 文件夹中的 '+label+' 成片';
    }
  }
  if(film.files.includes('mp4')){
    const video=element('video');
    video.controls=true;video.preload='metadata';video.playsInline=true;
    video.setAttribute('aria-label',film.title+'成片');video.src='scene/film.mp4#t=0.6';
    get('film').prepend(video);
  }
}

tools();library(stage());
