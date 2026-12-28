import {filmPick} from './film-pick.mjs';
import {filmReview} from './film-review.mjs';

const get=id=>document.getElementById(id);
const {title,nav,films,cli}=JSON.parse(get('data').textContent);
const video=get('video'),player=get('player'),bookmark=get('bookmark'),screen=get('screen');
const position=get('position'),play=get('play'),sound=get('sound'),expand=get('expand');
const pad=n=>String(n).padStart(2,'0');
const seconds=n=>Number(n.toFixed(3))+' 秒';
let active,cues;
const picker=filmPick(get,video,cli);
const review=filmReview({video,previous:get('previous'),next:get('next'),meter:get('meter'),edit:get('edit'),onFrame});

function onFrame(index,time){
  position.value=index;
  picker.frame(index);
  if(active.player)player.href=active.player+'?render=webgl&time='+time+'&autoplay=1';
  bookmark.href='#'+active.id+'/'+index;
  for(const cue of cues)cue.setAttribute('aria-pressed',cue.value===String(index));
}

function element(type,label){
  const node=document.createElement(type);
  node.textContent=label;
  return node;
}

function links(host,items){
  host.replaceChildren(...items.map(([name,url])=>{
    const a=element('a',name);
    a.href=url;
    return a;
  }));
}

function cueButton([index,label]){
  const button=element('button',label);
  button.append(element('span','F'+index));
  button.value=index;
  button.onclick=()=>review.seek(index);
  return button;
}

function card(film,i){
  const a=element('a',''),img=new Image();
  a.href='#'+film.id;
  img.src=film.poster;
  img.alt='';
  const heading=element('strong',film.title);
  heading.prepend(element('span',pad(i+1)));
  a.append(img,heading,element('small',film.category||seconds(film.duration)));
  a.onclick=event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    if(location.hash===a.hash)choose();
  };
  return a;
}

function open(film){
  active=film;
  const index=films.indexOf(film);
  document.title=film.title+' · '+title+' · SVG Live2D Studio';
  cards.forEach((item,i)=>item.setAttribute('aria-current',i===index?'true':'false'));
  get('number').textContent=pad(index+1)+' / '+pad(films.length);
  get('technique').textContent=film.category||'离线放映';
  get('name').textContent=film.title;
  get('note').textContent=film.note;
  get('spec').textContent=[film.width+' × '+film.height,Number(film.rate.toFixed(3))+' fps',
    seconds(film.duration),film.audio?'有声':'无声'].join('  ·  ');
  get('project').href=film.project;
  get('project').download=film.id+(film.byFrame?'.scene.json':'.svgrig.json');
  get('credit').textContent=film.credit;
  get('poses').hidden=!film.cues.length;
  get('error').hidden=true;
  player.hidden=!film.player;
  sound.hidden=!film.audio;
  position.max=film.count-1;
  cues=film.cues.map(cueButton);
  get('cues').replaceChildren(...cues);
  links(get('links'),film.links);
  picker.open(film);
  review.open({url:film.video,...film});
}

function choose(){
  if(location.hash==='#top'&&active)return;
  const [id,frame]=location.hash.slice(1).split('/');
  const film=films.find(f=>f.id===id)??films[0];
  if(film!==active)open(film);
  if(film.id===id&&/^\d+$/.test(frame))review.seek(Number(frame));
  if(screen.getBoundingClientRect().top<0)window.scrollTo(0,0);
}

function label(button,text){
  button.title=text;
  button.setAttribute('aria-label',text);
}

function playback(){
  label(play,video.paused?'播放':'暂停');
  play.querySelector('path').setAttribute('d',video.paused?'M5 3l12 7-12 7Z':'M5 4h3v12H5ZM12 4h3v12h-3Z');
}

video.controls=false;
video.addEventListener('play',playback);
video.addEventListener('pause',playback);
video.onclick=e=>{if(!picker.hit(e))play.click();};
play.onclick=()=>{
  if(video.paused)video.play().catch(e=>{if(e.name!=='AbortError')get('error').hidden=false;});
  else video.pause();
};
position.oninput=()=>review.seek(position.valueAsNumber);
sound.onclick=()=>{video.muted=!video.muted;};
video.addEventListener('volumechange',()=>{
  label(sound,video.muted?'取消静音':'静音');
  get('wave').setAttribute('d',video.muted?'M14 8l4 4m0-4l-4 4':'M14 6q4 4 0 8');
});
expand.hidden=!document.fullscreenEnabled;
expand.onclick=()=>document.fullscreenElement?document.exitFullscreen():get('viewer').requestFullscreen();
document.addEventListener('fullscreenchange',()=>label(expand,document.fullscreenElement?'退出全屏':'全屏'));
const cards=films.map(card);
get('title').textContent=title;
get('count').textContent=films.length+' 部作品';
get('shelf').append(...cards);
links(get('nav'),nav);
video.addEventListener('error',()=>{get('error').hidden=false;});
for(const link of [bookmark,player])link.addEventListener('click',()=>video.pause());
window.addEventListener('hashchange',choose);
window.addEventListener('pagehide',()=>video.pause());
choose();
