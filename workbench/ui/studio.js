const nativeNew=()=>$id('newProject').click();
function restoreFocus(){
 find('.hero-art video')?.pause();
 if(modal.open)modal.close();
 if(desk.open)desk.close();
 find('#assist').hidden=true;
 const skip=document.querySelector('.start-skip');
 if(skip)skip.click();
 if(location.hash)history.replaceState(null,'','#editor');
}
function canvasTool(word){
 restoreFocus();
 const input=$id('toolSearch');
 input.value=word;
 input.dispatchEvent(new Event('input',{bubbles:true}));
 input.focus();
 input.select();
}
function guardLoad(next,label){
 const info=studio.ai.info();
 if(info.revision===0&&info.title==='未命名工程'&&document.querySelector('.start-panel'))return next();
 popup('替换当前画布？',`<p>即将载入「${esc(label)}」。建议先另存当前工程「${esc(info.title)}」，未保存的修改会丢失。</p>
   <div class="row">${action('save','','另存当前工程','soft')}${action('dismiss','','取消','soft')}${action('replace','','继续载入','primary')}</div>`);
 find('[data-op="replace"]').onclick=()=>runSafely(next);
}
async function loadPreset(key){
 const row=byId(DB.projects,key);
 if(row?.kind==='scene'){
  recent(row.id);
  return openPanel(row.editor,row.title);
 }
 const portrait=key==='portrait-demo';
 if(!row&&!portrait)throw Error('找不到工程');
 const name=portrait?'巡夜猫':row.title;
 const open=async()=>{
  const previous=studio.ai.info();
  const data=portrait?JSON.parse($id('starter').textContent):await pageFile('presets/'+key);
  const current=studio.ai.info();
  if(current.revision!==previous.revision||current.title!==previous.title)throw Error('工程已变更，请重新选择');
  studio.load(data);
  restoreFocus();
  if(row)recent(row.id);
 };
 return guardLoad(open,name);
}
function launch(href){
 if(desktop&&!/^[a-z]+:/i.test(href)&&href.split(/[?#]/)[0].endsWith('.html')){
  return window.workshop('open',href);
 }
 window.open(href,'_blank','noopener,noreferrer');
}
function saveHint(job){
 if(['doctor','check'].includes(job))return '检查桌面环境与已安装的文件。';
 return '新建文件夹保存在 '+esc(state.base)+'，不会覆盖已有作品。';
}
const resultLabels={folder:'打开文件夹',editor:'打开编辑页',sheet:'查看校样',layers:'分层图',player:'播放',movie:'成片',gif:'动图',stream:'直播台',demo:'浏览示例'};
async function runJob(job,key='',active=false){
 if(!desktop||state.busy)return;
 state.busy=true;
 const notice=find('#running');
 if(modal.open)modal.close();
 notice.hidden=false;
 notice.innerHTML='<i></i>等待选择或处理文件，完成前请保留窗口';
 try{
  const answer=active?await window.workshop('active',job,JSON.stringify(studio.snapshot())):await window.workshop('run',job,key);
  if(answer.cancelled)return;
  const buttons=(answer.open||[]).map(id=>action('result',id,resultLabels[id],id==='folder'?'primary':'soft')).join('');
  popup('已完成',`<pre>${esc(answer.message)}</pre><div class="row">${buttons}</div>`);
 }finally{
  state.busy=false;notice.hidden=true;
 }
}
function about(){
 popup('SVG Live2D Studio',`<p>${edition}</p>
  <p>${desktop?'当前窗口可直接调用本机制作工具。点击修改保存位置后，后续任务会在新位置创建独立副本。':'网页版支持编辑、试摆、示例和手册。要使用拆图、视频编码和文件检查，请在 Windows 桌面版目录运行 setup-windows.cmd，完成后双击「打开 SVG Live2D Studio.cmd」。'}</p>
  ${desktop?`<p class="metadata">${saveHint('make')}</p><div class="row">${action('folder','','修改保存位置','soft')}${action('run','doctor','运行环境检查','soft')}${action('run','check','文件校验','soft')}</div>`:''}
  <h3>快捷键</h3><p>Ctrl + K　工作台与当前画布之间切换<br> /　搜索当前工作台或画布工具<br>Esc　关闭面板</p>
  <div class="row">${link('Guide/read/docs--RIGHTS.html','作品来源与使用范围','soft')}${link('Guide/index.html','制作手册','soft')}${online?link(repository,'GitHub','soft'):''}</div>`);
}
function render(){
 const methodSearch=state.tab==='skills'&&state.filter!=='全部';
 const searching=state.query.trim()&&!methodSearch&&state.tab!=='showcase';
 const views={home,showcase,tools,skills:skillPage,library,labs,guide:guidePage,star:()=>combined(true)};
 find('.hero-art video')?.pause();
 content.innerHTML=searching?combined(false):views[state.tab]();
 if(!searching&&state.tab==='home')heroMotion();
 root.querySelectorAll('.rail nav button').forEach(el=>{
  el.setAttribute('aria-current',!searching&&el.dataset.key===state.tab?'page':'false');
 });
 search.placeholder=methodSearch?'搜索'+state.filter+'或编号':
  state.tab==='showcase'?'搜索角色、动作或版本':'搜索作品、工具或技能';
}
function switchTab(name){
 const group=Object.hasOwn(filmRoutes,name)?filmRoutes[name]:null;
 if(group)name='showcase';
 if(!Object.hasOwn(nav,name))name='home';
 if(modal.open)modal.close();
 state.tab=name;state.filter=group||'全部';state.query='';state.page=1;search.value='';
 render();
 content.scrollTop=0;
 const hash='#'+(group?filmRoute(group):name);
 if(location.hash!==hash)history.replaceState(null,'',hash);
}
function showDesk(tab='home'){
 if(!desk.open)desk.showModal();
 window.studio?.pause();
 find('#assist').hidden=true;
 find('#current').innerHTML=projectFrame();
 switchTab(tab);
 find('.rail nav [aria-current="page"]')?.focus({preventScroll:true});
}
