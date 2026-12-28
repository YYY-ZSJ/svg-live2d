async function runSafely(fn){
 try{await fn();}
 catch(error){
  if(desk.open)popup('未能完成',`<pre>${esc(error.message)}</pre>`);
  else toast(error.message);
 }
}
function favorite(value){
 const i=state.stars.indexOf(value);
 if(i===-1)state.stars.push(value);else state.stars.splice(i,1);
 remember();
 for(const el of root.querySelectorAll('[data-op="star"]')){
  if(el.dataset.key!==value)continue;
  el.classList.toggle('picked',i===-1);
  el.title=el.title.replace(/^(取消)?收藏/,i===-1?'取消收藏':'收藏');
  el.setAttribute('aria-label',el.title);
 }
 if(state.tab==='star')render();
}
function chooseFilter(label){
 state.filter=label;state.page=1;state.query='';search.value='';
 content.scrollTop=0;
 render();
}
async function pickFolder(){
 const reply=await window.workshop('folder');
 state.base=reply.folder;
 about();
}
const actions={
 spotlight:changeSpotlight,'film-filter':filterFilms,replay,
 browse:filter=>switchTab(filmRoute(filter)),playlist:id=>watch(id,'list'),
 'step-film':id=>watch(id,find('#filmMode').value),
 tab:switchTab,star:favorite,filter:chooseFilter,tool:toolDetails,skill:skillDetails,watch,project:projectDetails,
 edit:loadPreset,portrait:()=>loadPreset('portrait-demo'),new:()=>{restoreFocus();nativeNew();},
 open:loadFile,psd:()=>psdPanel(),canvas:restoreFocus,find:canvasTool,ai:assistant,about,
 prompt:id=>copy(byId(DB.skills,id).prompt),copy,
 'skill-pack':skillPack,
 export:()=>{restoreFocus();$id('openExport').click();},
 save:()=>$id('save').click(),
 dismiss:()=>modal.close(),
 clear:()=>{search.value='';state.query='';state.page=1;render();search.focus();},
 page:number=>{state.page=Number(number);render();content.scrollTop=0;},
 folder:pickFolder,run:job=>runJob(job),case:id=>runJob('make',id),render:id=>runJob('release',id),
 'panel-close':closePanel,external:launch,'send-pose':sendPose,
 active:job=>runJob(job,'',true),
 result:id=>window.workshop('result',id),
};
const editorActions=new Set(['edit','portrait','new','open','psd','canvas','find','ai','export','save','send-pose']);
function click(event){
 const el=event.target.closest('button,a');
 if(!el)return;
 if(state.busy&&el.closest('#desk')){event.preventDefault();return;}
 if(el.localName==='a'){
  if(!el.hasAttribute('download')){
   const url=el.getAttribute('href');
   if(desktop&&/^https?:/i.test(url)){
    event.preventDefault();runSafely(()=>window.workshop('reference',url));return;
   }
   if(url.split(/[?#]/)[0].endsWith('.html')){
    event.preventDefault();runSafely(()=>openPanel(url,el.textContent.trim()||el.querySelector('img')?.alt||'Studio'));
   }
  }
  return;
 }
 const {op,key}=el.dataset;
 if(!op||op==='replace')return;
 event.preventDefault();
 if(editorActions.has(op)&&!requireEditor())return;
 if(el.closest('#assist'))runSafely(()=>aiAction(op));
 else if(Object.hasOwn(actions,op))runSafely(()=>actions[op](key));
}
function shortcut(e){
 if(e.isComposing)return;
 if(state.busy&&desk.open&&(e.key==='Escape'||(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k')){
  e.preventDefault();e.stopImmediatePropagation();return;
 }
 if(panel?.open){
  if(e.key==='Escape'&&!modal.open){e.preventDefault();closePanel();}
  return;
 }
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
  if(document.querySelector('dialog[open]'))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(modal.open)modal.close();
  if(desk.open){if(requireEditor())restoreFocus();}
  else{if(draft)closeAssistant();showDesk(state.tab);}
  return;
 }
 if(!desk.open)return;
 if(e.key==='Escape'){
  e.preventDefault();e.stopImmediatePropagation();
  if(modal.open)modal.close();
  else if(search.value)actions.clear();
  else if(requireEditor())restoreFocus();
 }else if(e.key==='/'&&!modal.open&&root.activeElement!==search){
  e.preventDefault();e.stopImmediatePropagation();search.focus();
 }
}
function events(){
 root.addEventListener('click',click);
 window.addEventListener('drop',event=>{
  if(desk.open||panel.open||event.dataTransfer?.files.length!==1)return;
  const file=event.dataTransfer.files[0];
  if(!/\.(psd|scene\.json)$/i.test(file.name))return;
  event.preventDefault();event.stopImmediatePropagation();runSafely(()=>openArtwork(file));
 },true);
 desk.addEventListener('dragover',event=>{
  if(!event.dataTransfer.types.includes('Files'))return;
  event.preventDefault();event.dataTransfer.dropEffect='copy';desk.classList.add('dragging');
 });
 desk.addEventListener('dragleave',event=>{if(!event.relatedTarget)desk.classList.remove('dragging');});
 desk.addEventListener('drop',event=>{desk.classList.remove('dragging');event.preventDefault();event.stopPropagation();
  if(state.busy)return;
  const files=event.dataTransfer?.files;
  if(files?.length===1)runSafely(()=>openArtwork(files[0]));
  else toast('请一次拖入一个工程或画稿');});
 modal.addEventListener('close',()=>{
  if(!modal.open){stopFilm();modal.replaceChildren();}
 });
 modal.addEventListener('click',e=>{
  if(e.target===modal&&e.offsetX<0)modal.close();
 });
 window.addEventListener('keydown',shortcut,true);
 root.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&event.target===find('#ai-q'))aiAction('ai-find');
  if(event.key==='Escape'&&!find('#assist').hidden)closeAssistant();
  if(desk.open||event.target.closest('#assist'))event.stopPropagation();
 });
 search.addEventListener('input',()=>{
  state.query=search.value;state.page=1;content.scrollTop=0;render();
 });
 find('#request').addEventListener('input',()=>{
  if(draft){studio.ai.discard();draft=null;note('请求已更改，请重新试算。');}
 });
 window.addEventListener('hashchange',()=>{
  const tab=location.hash.slice(1);
  if(Object.hasOwn(nav,tab)||Object.hasOwn(filmRoutes,tab))showDesk(tab);
 });
 window.addEventListener('beforeunload',e=>{
  if(state.busy){e.preventDefault();e.returnValue=true;}
 });
}
