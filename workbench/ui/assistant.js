let draft=null;
function assistantPanel(){
 return `<div class="pop-title"><h2>${icon('wand')} AI 局部试算</h2>${action('ai-close','',icon('close',17),'icon-button','关闭试算')}</div>
  <div class="ai-body"><p id="ai-title"></p><div class="row"><input id="ai-q" placeholder="部件、参数或骨骼名" aria-label="查询当前工程">${action('ai-find','','查找','soft')}</div>
  <label for="request">Studio 操作 JSON</label>
  <textarea id="request" spellcheck="false" placeholder="粘贴 AI 编写的 do 请求"></textarea>
  <div class="row">${action('ai-sample','','眨眼示例','textlink')}${action('ai-prompt','',icon('copy',14)+'复制当前摘要','textlink')}</div>
  <div class="row">${action('try','','试算','primary')}${action('apply','','应用此稿','soft')}${action('discard','','丢弃','soft')}</div>
  <output id="ai-result" role="status"></output>
  <div class="row">${action('undo','','撤销','soft')}${action('redo','','重做','soft')}${link('Guide/read/studio--AI制作.html','指令手册 '+icon('leave',14),'textlink')}</div></div>`;
}
function note(info){
 const result=find('#ai-result');
 result.textContent=typeof info==='string'?info:JSON.stringify(info,null,2).slice(0,1600);
 const data=studio.ai.info();
 find('#ai-title').textContent=`${data.title} · 修订 ${data.revision} · ${data.counts.params} 参数 · ${data.counts.bones} 骨 · ${data.counts.tracks} 轨 · ${data.counts.clips} 片段`;
 find('[data-op="apply"]').disabled=!draft;
 find('[data-op="discard"]').disabled=!draft;
}
function closeAssistant(){
 if(draft)studio.ai.discard();
 draft=null;
 find('#assist').hidden=true;
}
function assistant(){
 restoreFocus();
 find('#assist').hidden=false;
 const request=find('#request');
 request.value='';
 note('可先查对象，或让 AI 按工程摘要写一份请求。试算只在画布上预览，应用后可整批撤销。');
 find('#ai-q').focus();
}
function blinkExample(){
 const {duration,face,revision}=studio.ai.info();
 if(duration<=0||!face?.blink){
  note('当前工程没有通用 blink 参数。可从开始页打开「试调头像」，或按实际参数编写请求。');
  return;
 }
 const at=Number((duration*.5).toFixed(4));
 find('#request').value=JSON.stringify({revision,cues:[{at,face:{blink:1}}]},null,2);
 find('#request').dispatchEvent(new Event('input'));
 note('眨眼示例已填入。点试算，在画布上查看闭眼状态。');
}
function tryRequest(){
 const text=find('#request').value;
 if(!text.trim())throw Error('先粘贴一份操作 JSON，或选择眨眼示例');
 let request;
 try{request=JSON.parse(text);}catch{throw Error('操作 JSON 解析失败，请检查字段和括号');}
 if(!request||Array.isArray(request)||typeof request!=='object')throw Error('操作必须是 JSON 对象');
 const info=studio.ai.info();
 request.revision??=info.revision;
 if(request.revision!==info.revision)throw Error('修订号与画布不符，请重新查询');
 if(draft){studio.ai.discard();draft=null;}
 const result=studio.ai.preview(request);
 draft={request,text};
 note({状态:'仅试算，原稿未改',时刻:result.at,有变化:result.changed,修订:info.revision});
}
async function applyRequest(){
 if(!draft||draft.text!==find('#request').value)throw Error('请先试算当前内容');
 const {request}=draft;
 if(studio.ai.info().revision!==request.revision)throw Error('工程已改变，请重新试算');
 // 只有原来的草案仍在画布时才能应用，防止从预览期间更换的项目提交。
 studio.ai.find({q:'',limit:1},true);
 const result=await studio.ai.apply(request);
 draft=null;
 note({状态:'已应用，可撤销',修订:result.revision});
}
async function aiAction(key){
 try{
  if(key==='ai-find'){
   const q=find('#ai-q').value.trim();
   return note(q?studio.ai.find(q):studio.ai.info());
  }
  if(key==='ai-sample')return blinkExample();
  if(key==='ai-prompt')return await copy(JSON.stringify(studio.ai.info()));
  if(key==='ai-close')return closeAssistant();
  if(key==='try')return tryRequest();
  if(key==='apply')return await applyRequest();
  if(draft){studio.ai.discard();draft=null;}
  if(key==='undo'||key==='redo'){
   await studio.dispatch({op:key});
   return note(key==='undo'?'已撤销。':'已重做。');
  }
  note('已丢弃试算。');
 }catch(error){note(error.message);}
}
