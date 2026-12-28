const examples=DB.projects.filter(p=>p.video).map(p=>({...p,group:'Studio 示例',variant:p.kind==='scene'?'分场剪辑':'角色动画',preset:true}));
const films=[...DB.films,...examples];
const featured=films[0];
const filmRoutes={'showcase/summon':'召唤动画','showcase/puppet':'木偶动画','showcase/examples':'Studio 示例'};
const filmGroups=Object.values(filmRoutes).filter(group=>films.some(p=>p.group===group));
const filmRoute=group=>Object.keys(filmRoutes).find(key=>filmRoutes[key]===group)||'showcase';
const duration=row=>Number(row.seconds.toFixed(1))+' s';

function filmCard(row){
 const saved=(row.preset?'p:':'v:')+row.id;
 const title=row.title+' · '+row.variant;
 const position=row.focus!=null?` style="object-position:50% ${row.focus}%"`:'';
 const background=!position&&row.width/row.height<1.74?`<img loading="lazy" class="backdrop" src="${esc(row.image)}" alt="">`:'';
 const image=`${background}<img loading="lazy" src="${esc(row.image)}" alt=""${position}>
  <i>${icon('play',15)}</i><time>${duration(row)}</time>`;
 return `<article class="film reel" data-film="${esc(row.id)}">
   <div class="thumb">${action('watch',row.id,image,'still'+(position?' crop':''),'播放 '+title)}
    ${star(saved,title)}</div>
   <div class="film-info"><h3>${action('watch',row.id,esc(row.title))}</h3>
   <small>${esc(row.variant)}<span>${Math.round(row.fps)} fps</span></small></div></article>`;
}
function spotlight(filter='精选'){
 const all=filter==='精选';
 const list=films.filter(p=>p!==featured&&(all||p.group===filter)).slice(0,4);
 const filters=['精选',...filmGroups.filter(g=>g!=='Studio 示例')];
 const tabs=filters.map(f=>action('spotlight',f,esc(f),f===filter?'on':'')).join('');
 const more=action('browse',all?'全部':filter,(all?'全部作品':'查看更多')+icon('arrow',16),'textlink');
 return `<div class="section"><h2>作品展示</h2><div class="chips">${tabs}</div>${more}</div>`+
  grid(list.length?list:[featured],filmCard,'films reels');
}
function changeSpotlight(filter){
 find('#spotlight').innerHTML=spotlight(filter);
 find('#spotlight .on').focus({preventScroll:true});
}
function showcase(){
 const list=films.filter(p=>(state.filter==='全部'||p.group===state.filter)&&matches(p));
 const tabs=['全部',...filmGroups].map(f=>{
  const count=films.filter(p=>f==='全部'||p.group===f).length;
  return action('film-filter',f,esc(f)+`<span>${count}</span>`,f===state.filter?'on':'');
 }).join('');
 const playAll=list.length>1?action('playlist',list[0].id,icon('play',16)+'顺序播放','primary'):'';
 return head('作品展示','点击封面播放原片。可按角色、动作或版本搜索。',playAll)+
  `<div class="chips film-tabs">${tabs}</div>`+grid(list,filmCard,'films reels');
}
function filterFilms(value){
 state.filter=value;
 history.replaceState(null,'','#'+filmRoute(value));
 render();
 content.scrollTop=0;
}
function filmSource(row){
 if(!row.preset)return '';
 return action('edit',row.id,'进入编辑','primary')+action('project',row.id,'工程详情','soft');
}
function stopFilm(){
 const player=modal.querySelector('video');
 if(!player)return;
 player.onended=null;
 player.pause();
 player.removeAttribute('src');
 player.load();
}
function watch(id,mode='once'){
 const row=byId(films,id);
 if(!row)throw Error('展映目录中没有这部作品');
 const visible=Array.from(content.querySelectorAll('[data-film]'),node=>node.dataset.film);
 const queue=visible.includes(id)?visible:films.filter(p=>p.group===row.group).map(p=>p.id);
 const index=queue.indexOf(id);
 const next=offset=>queue[(index+queue.length+offset)%queue.length];
 const move=queue.length<2?'':action('step-film',next(-1),'上一部','soft')+
  `<small>${index+1} / ${queue.length}</small>`+action('step-film',next(1),'下一部','soft');
 find('.hero-art video')?.pause();
 popup(row.title,`<video controls autoplay playsinline src="${esc(row.video)}" poster="${esc(row.image)}" aria-label="${esc(row.title)}"></video>
  <div class="row"><div><b>${esc(row.subtitle||row.variant)}</b>
   <p>${row.width} × ${row.height} · ${row.fps} fps · ${row.frames} 帧 · ${duration(row)}</p></div>
   ${filmSource(row)}</div><div class="row playback">${move}
   ${action('replay','',icon('history',16)+'重播','soft') }
   <select id="filmMode" aria-label="播放方式"><option value="once">单片播放</option><option value="loop">单片循环</option>
    ${move?'<option value="list">顺序播放</option>':''}</select></div>`,'cinema');
 const video=modal.querySelector('video');
 const select=find('#filmMode');
 select.value=mode;
 video.loop=mode==='loop';
 select.onchange=()=>{video.loop=select.value==='loop';};
 video.onended=()=>{
  if(modal.open&&video.isConnected&&select.value==='list'&&index<queue.length-1)watch(next(1),'list');
 };
 video.onerror=()=>{
  if(!video.isConnected||!video.hasAttribute('src'))return;
  find('#popNote').textContent='未能读取原片，请检查套件是否完整解压。';
  find('#popNote')?.removeAttribute('hidden');
 };
}
function replay(){
 const video=modal.querySelector('video');
 video.currentTime=0;
 return video.play();
}
