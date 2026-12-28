function loadFile(){
 const input=document.createElement('input');
 input.type='file';
 input.accept='.svg,.svgrig,.json,.psd';
 input.onchange=()=>{if(input.files[0])runSafely(()=>openArtwork(input.files[0]));};
 input.click();
}
function sendFile(input,file){
 const transfer=new DataTransfer();
 transfer.items.add(file);
 input.files=transfer.files;
 input.dispatchEvent(new Event('change',{bubbles:true}));
}
function psdPanel(file){
 const input=document.querySelector('input[accept=".psd"]');
 if(!input)throw Error('PSD 解码组件未加载，请完整解压后重试');
 restoreFocus();
 const pane=input.closest('details');
 for(let parent=pane;parent;parent=parent.parentElement?.closest('details'))parent.open=true;
 if(file){
  sendFile(input,file);
  pane.querySelector('[data-open]').click();
 }
 if(input.getClientRects().length){
  input.scrollIntoView({block:'center'});
  input.focus({preventScroll:true});
 }else canvasTool('PSD');
}
async function openArtwork(file){
 if(!requireEditor())return;
 const name=file.name.toLowerCase();
 if(name.endsWith('.json')){
  const head=await file.slice(0,16384).text();
  if(name.endsWith('.scene.json')||/"format"\s*:\s*"svg-live2d\.scene"/.test(head)){
   const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
   if(data?.format!=='svg-live2d.scene')throw Error('请检查分场文件格式');
   const [start,end]=await pageFile('scene');
   const safe=JSON.stringify(data).replaceAll('<','\\u003c');
   return openPanel('about:blank',data.title||file.name,start+safe+end);
  }
 }
 if(!/\.(svg|json|svgrig|psd)$/.test(name))throw Error('请拖入分层 SVG、PSD、角色或分场 JSON。其他文件可在制作工具中处理。');
 return guardLoad(()=>{
  if(name.endsWith('.psd'))return psdPanel(file);
  restoreFocus();
  sendFile($id('file'),file);
 },file.name);
}
