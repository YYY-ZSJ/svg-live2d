import {offlineRecovery,confirmRemoval} from './recovery-panel.mjs';
import {download} from './scene-delivery.mjs';

const el=id=>document.getElementById(id);

export function sceneRecovery({load,run,stop}){
  const button=el('recovery'),dialog=el('recoveryPanel'),enabled=el('autoSave');
  const list=el('savedEdits'),info=el('recoveryInfo'),message=dialog.querySelector('output');
  let db,revision=0,version=0,listing=0;
  const store=()=>db??=offlineRecovery('scene:'+location.pathname);
  function status(state,title){
    button.dataset.state=state;
    button.textContent=state==='error'?'保存失败':state==='saving'?'保存中…':state==='off'?'手动保存':'本机恢复';
    button.title=title;
  }
  function reset(){
    version++;
    status(enabled.checked?'ready':'off',enabled.checked?'下一次剪辑时自动保存到本机':'本页暂停自动保存，仍可查看已有记录');
  }
  function opened(){
    db?.opened();revision=0;reset();
  }
  async function save(film,{frame,range}){
    if(!enabled.checked)return;
    const ticket=++version;
    status('saving','正在本机保存分场工程');
    try{
      await store().save({title:film.title,revision:++revision,film,frame,range:[...range]});
      if(ticket===version)status('saved','已自动保存到本机 · '+new Date().toLocaleTimeString());
    }catch(e){
      if(ticket===version)status('error','自动保存失败，请另存工程 · '+e.message);
    }
  }
  function describe(){
    const row=list.selectedOptions[0];
    info.textContent=row?.title??'当前页面尚无自动保存记录';
    for(const key of ['restoreEdit','downloadEdit','deleteEdit'])el(key).disabled=!row;
  }
  async function refresh(){
    const chosen=list.value,ticket=++listing;
    list.replaceChildren();describe();message.textContent='';
    info.textContent='正在读取本机记录…';
    let rows;
    try{rows=await store().list();}
    catch(e){
      if(ticket!==listing)return;
      info.textContent='读取失败，请另存当前工程';throw e;
    }
    if(ticket!==listing||!dialog.open)return;
    for(const row of rows){
      const stamp=new Date(row.saved).toLocaleString();
      const item=new Option(stamp+' · '+row.title,row.id);
      item.title=row.title+' · 第 '+row.revision+' 次编辑 · '+stamp;
      list.add(item);
    }
    if(rows.some(row=>row.id===chosen))list.value=chosen;
    describe();
  }
  enabled.onchange=reset;
  list.onchange=describe;
  button.onclick=run(async()=>{
    stop();dialog.showModal();await refresh();
  });
  el('refreshEdits').onclick=run(refresh);
  el('downloadEdit').onclick=run(async()=>{
    const entry=await store().open(list.value);
    download('recovered.scene.json',entry.film);
  });
  el('restoreEdit').onclick=run(async()=>{
    const key=list.value,entry=await store().open(key);
    if(dialog.open&&list.value===key){load(entry.film,entry);dialog.close();}
  });
  el('deleteEdit').onclick=run(async()=>{
    if(!confirmRemoval(list))return;
    const earlier=version;
    if(await store().remove(list.value)&&earlier===version)reset();
    await refresh();
  });
  return {opened,save};
}
