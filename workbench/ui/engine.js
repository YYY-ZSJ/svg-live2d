// 离线页已有编辑器和 import map。静态站点则先展示作品和工具，再按原始字节还原模块。
const enginePath=document.currentScript?.dataset.engine;
let bootError='';
function jsSource(bytes){
 return 'data:text/javascript;base64,'+btoa(bytes);
}
async function loadEngine(){
 const response=await fetch(enginePath);
 if(!response.ok)throw Error('HTTP '+response.status);
 const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
 const {psd,modules}=await new Response(stream).json();
 const map=document.createElement('script');
 map.type='importmap';
 const imports=Object.fromEntries(Object.entries(modules).map(([name,bytes])=>[name,jsSource(bytes)]));
 map.textContent=JSON.stringify({imports});
 document.head.append(map);
 await new Promise((resolve,reject)=>{
  const decoder=document.createElement('script');
  decoder.id='psd-decoder';
  decoder.src=jsSource(psd);
  decoder.onload=resolve;
  decoder.onerror=()=>reject(Error('PSD 解码器载入失败'));
  document.head.append(decoder);
 });
 await import('studio/ui.mjs');
 if(!window.studio?.ai)throw Error('没有可用的画布');
}
function requireEditor(){
 if(window.studio?.ai)return true;
 toast(bootError||'正在加载画布，完成后即可编辑。作品和手册可以先看。');
 return false;
}

async function startEditor(route){
 const loader=find('#editor-note');
 if(!desk.open){
  loader.classList.add('loading');
  loader.innerHTML=logo()+'<strong>SVG Live2D Studio</strong><progress aria-label="正在加载编辑器"></progress>正在加载编辑器…';
  loader.hidden=false;
 }
 try{
  await loadEngine();
  if(desk.open)studio.pause();
 }catch(error){
  bootError='画布未加载，请刷新重试或下载离线网页版。';
  console.error('Studio',error);
  if(!desk.open){
   showDesk();
   history.replaceState(null,'','#'+route);
  }
  toast(bootError);
 }finally{
  loader.hidden=true;
  loader.classList.remove('loading');
  find('#current').innerHTML=projectFrame();
 }
 return !bootError;
}
