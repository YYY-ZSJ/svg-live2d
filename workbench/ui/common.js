const nav={home:'开始',showcase:'作品展示',tools:'制作工具',skills:'技能库',library:'示例工程',labs:'专项练习',guide:'制作手册',star:'我的收藏'};
const $id=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const byId=(rows,id)=>rows.find(row=>row.id===id);
const desktop=typeof window.workshop==='function';
const online=!desktop&&['https:','http:'].includes(location.protocol);
const repository='https://github.com/YYY-ZSJ/svg-live2d';
const release=repository+'/releases/tag/v'+encodeURIComponent(DB.version);
const edition='v'+esc(DB.version)+' · '+(desktop?'桌面版':'网页版');
const host=document.createElement('div');
host.id='studio-workspace';
const root=host.attachShadow({mode:'open'});
const find=s=>root.querySelector(s);
function prefs(){
 try{
  const saved=JSON.parse(localStorage.getItem('studio.workbench.1'));
  if(Array.isArray(saved?.stars)&&Array.isArray(saved?.recent))return saved;
 }catch{}
 return {stars:[],recent:[]};
}
const state={tab:'home',filter:'全部',...prefs(),query:'',busy:false,base:'',page:1};
let desk,content,search,modal,timer,methods;
function remember(){
 const {stars,recent}=state;
 try{localStorage.setItem('studio.workbench.1',JSON.stringify({stars,recent}));}catch{}
}
function recent(id){
 state.recent=[id,...state.recent.filter(key=>key!==id)].slice(0,4);
 remember();
}
function toast(message){
 const box=desk.open?find('#notice'):find('#editor-note');
 box.textContent=message;box.hidden=false;
 clearTimeout(timer);timer=setTimeout(()=>{box.hidden=true;},3400);
}
function action(kind,value,label,style='',hint=''){
 return `<button type="button" class="${style}" data-op="${kind}" data-key="${esc(value)}"${hint?` aria-label="${esc(hint)}" title="${esc(hint)}"`:''}>${label}</button>`;
}
function route(tab,label,style=''){
 return action('tab',tab,label,style);
}
function link(href,label,style=''){
 return `<a class="${style}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
}
function star(id,title){
 const active=state.stars.includes(id);
 return action('star',id,icon('star',17),'bookmark'+(active?' picked':''),(active?'取消收藏':'收藏')+' · '+title);
}
function keyword(word,text){
 if(text.includes(word))return true;
 if(!/^[\u3400-\u9fff]{4,48}$/.test(word))return false;
 const phrase=word.replace(/如何|怎么|之后|的时候|[时后的与和被]/g,'');
 const pos=[0];
 for(let end=2;end<=phrase.length;end++){
  if(pos.some(i=>end-i>=2&&text.includes(phrase.slice(i,end))))pos.push(end);
 }
 return !!phrase&&pos.includes(phrase.length);
}
function matches(row){
 const value=Object.values(row).join(' ').toLowerCase();
 return state.query.toLowerCase().trim().split(/\s+/).every(k=>keyword(k,value));
}
function section(title,more='',info=''){
 return `<div class="section"><h2>${esc(title)}${info?`<span>${esc(info)}</span>`:''}</h2>${more}</div>`;
}
function chips(values){
 return `<div class="chips">${values.map(v=>action('filter',v,esc(v),v===state.filter?'on':'')).join('')}</div>`;
}
function fallback(text='没有匹配项。试试更短的关键词。'){
 return `<div class="empty">${icon('search',23)}<span>${esc(text)}</span>${state.query? action('clear','','清空搜索','soft'):''}</div>`;
}
function grid(rows,draw,type='cards'){
 return rows.length?`<div class="${type}">${rows.map(draw).join('')}</div>`:fallback();
}
function head(title,subtitle,extra=''){
 return `<div class="page-title"><div><h1>${title}</h1><p>${subtitle}</p></div>${extra}</div>`;
}
function popup(title,body,kind=''){
 if(modal.open){stopFilm();modal.close();}
 modal.className=kind;
 modal.innerHTML=`<div class="pop-title"><h2>${esc(title)}</h2>${action('dismiss','',icon('close',20),'icon-button','关闭')}</div><div class="pop-content">${body}</div><div id="popNote" role="status" hidden></div>`;
 modal.showModal();
}
function pageFile(file){
 return new Promise((resolve,reject)=>{
  const tag=document.createElement('script');
  tag.src='Desk/'+file+'.js';
  tag.onload=()=>{const data=tag.payload;tag.remove();data?resolve(data):reject(new Error('数据包内容不完整'));};
  tag.onerror=()=>{tag.remove();reject(new Error('缺少配套文件，请完整解压后重试'));};
  document.head.append(tag);
 });
}
async function copy(text){
 try{await navigator.clipboard.writeText(text);}
 catch{
  const box=document.createElement('textarea');
  (modal.open?modal:desk).append(box);box.value=text;box.select();
  const ok=document.execCommand('copy');box.remove();
  if(!ok){popup('复制文本',`<textarea readonly>${esc(text)}</textarea>`);find('#detail textarea').select();return;}
 }
 if(modal.open){const msg=find('#popNote');msg.textContent='已复制';msg.hidden=false;}
 else toast('已复制');
}
function projectFrame(){
 if(!window.studio?.ai)return '<span>'+(bootError?'画布未加载':'正在加载画布…')+'</span>';
 const info=window.studio.ai.info();
 const w=Math.round(info.view[2]),h=Math.round(info.view[3]);
 return `<span>${esc(info.title)}</span><small>${w} × ${h}</small>`;
}
function currentButton(){
 return action('canvas','',icon('editor')+'<span>进入画布</span>','back-to','转到当前工程');
}
function shell(){
 return `<aside class="rail">
   <div class="logo">${logo()}<b>SVG Live2D<span>Studio</span></b></div>
   <nav>${Object.entries(nav).map(([id,label])=>route(id,icon(id,19)+`<span>${label}</span>`)).join('')}</nav>
   <div class="rail-end">
    ${action('about','',icon('screen',17)+`<span>${edition}</span>`,'version','SVG Live2D Studio '+edition)}
    ${online?link(repository,'GitHub '+icon('leave',14),'repo-link'):''}
   </div>
  </aside>
  <div class="work">
   <header><label class="query">${icon('search')}<input type="search" id="query" placeholder="搜索作品、工具或技能" aria-label="搜索 Studio" autocomplete="off"><kbd>/</kbd></label>
    <div id="current"></div>
    ${online?link(release,icon('download',16)+'下载<span> Studio</span>','get-studio'):''}
    ${currentButton()}</header>
   <main id="content"></main>
   <div id="running" role="status" hidden></div>
   <div id="notice" role="status" hidden></div>
  </div>`;
}
