let panel,frame,poseTitle,poseWaiting=0;
function openPanel(href,title,scene=''){
 if(!scene&&(!/^(?:Studio|Desk|Labs|Library|Guide|Show)\/[^?\\:]+\.html(?:[?#].*)?$/i.test(href)||href.includes('../')))return launch(href);
 if(modal.open)modal.close();
 const model=DB.skills.find(row=>row.model===href);
 poseTitle=model?.title||'';
 const label=model?model.title+' · 试摆':title;
 const content=`<div class="panel-bar">
   ${action('panel-close','',icon('arrow')+'返回 Studio','exit-panel')}
   <b>${esc(label)}</b>
   ${model?action('send-pose','',icon('layers')+'送入画布','mint','把当前矢量姿态作为新 SVG 送入画布'):''}
   ${scene?'':action('external',href,icon('leave',16),'icon-button','在独立窗口打开')}
  </div>
  <iframe title="${esc(label)}" src="${esc(href)}"></iframe>`;
 panel.innerHTML=content;
 frame=panel.querySelector('iframe');
 if(scene)frame.srcdoc=scene;
 panel.showModal();
}
function closePanel(){
 clearTimeout(poseWaiting);poseWaiting=0;
 if(panel.open)panel.close();
 if(frame)frame.remove();
 frame=null;
}
function sendPose(){
 if(!poseTitle||!frame||poseWaiting)return;
 frame.contentWindow.postMessage({type:'studio:export-pose'},'*');
 poseWaiting=setTimeout(()=>{
  poseWaiting=0;
  popup('暂时无法读取姿态','<p>请等试摆页加载完成后重试，或在试摆页中导出 SVG 再打开。</p>');
 },4500);
}
function receive(event){
 if(!panel.open||!frame||event.source!==frame.contentWindow)return;
 const data=event.data;
 if(data?.type==='studio:return'&&Object.hasOwn(nav,data.tab)){
  closePanel();showDesk(data.tab);return;
 }
 if(data?.type!=='studio:pose'||!poseWaiting||!poseTitle)return;
 clearTimeout(poseWaiting);poseWaiting=0;
 if(data.error||typeof data.svg!=='string'||!data.svg.includes('<svg')){
  popup('未能导入',`<p>${esc(data.error||'没有找到矢量姿态。')}</p>`);return;
 }
 const file=new File([data.svg],poseTitle+'.svg',{type:'image/svg+xml'});
 const transfer=new DataTransfer();
 transfer.items.add(file);
 closePanel();
 restoreFocus();
 // 走编辑器自身的导入确认。使用者仍可取消或先保存现有工程。
 $id('board').parentNode.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));
}
function panelEvents(){
 panel=find('#panel');
 panel.addEventListener('cancel',event=>{event.preventDefault();closePanel();});
 window.addEventListener('message',receive);
}
