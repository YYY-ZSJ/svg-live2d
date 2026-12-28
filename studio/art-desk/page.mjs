import {documentSession} from 'studio/model.mjs';
import {findItems} from 'studio/ai-query.mjs';
import {prepareEdit} from 'studio/ai-task.mjs';
import {download} from 'studio/stream-view.mjs';
import {filmReview} from 'studio/film-review.mjs';
import {workshopPreview} from 'studio/workshop-preview.mjs';
import {sameDrawing} from './compare.mjs';

const el=id=>document.getElementById(id);
const cases=JSON.parse(el('cards').textContent);
const video=document.querySelector('video'),dialog=document.querySelector('dialog');
const preview=workshopPreview();
const movie=filmReview({video,meter:el('filmClock'),previous:el('previous'),next:el('next'),edit:el('filmEdit')});
for(const key of ['editor','player'])preview.linkTime(el(key));
const printable=data=>JSON.stringify(data,null,2);
let work,step,generated,bytes=false;

function buttons(group,selected){
  for(const b of el(group).children)b.setAttribute('aria-pressed',b.value===selected);
}

function editorFor(after){
  return work.id+'/'+(after!==Boolean(work.reverse)?'variant-editor.html':'editor.html');
}

function versionLinks(){
  const selected=el('versions').querySelector('[aria-pressed=true]').value;
  const after=selected==='draft';
  const variant=after!==Boolean(work.reverse);
  const prefix=work.id+'/';
  const label=after?'改后':'改前';
  el('project').textContent='下载'+label+'稿';
  el('project').download=work.id+'-'+(after?'after':'before')+'.svgrig.json';
  el('editor').textContent='编辑'+label+'稿 ↗';
  el('editor').href=editorFor(after);
  el('project').href=prefix+(variant?'variant.svgrig.json':'project.svgrig.json');
  el('project').onclick=event=>{
    event.preventDefault();
    download(after?work.after:work.before,event.currentTarget.download);
  };
  el('project').hidden=el('editor').hidden=selected==='start';
}

function clearResult(){
  generated=undefined;
  el('save').disabled=true;
  el('result').textContent='';
  el('copyNote').textContent='';
  el('result').classList.remove('error');
  el('reply').hidden=true;
}

function choose(task){
  step=task;
  clearResult();
  buttons('tasks',step);
  const root=work.id+'/',from=work.reverse?'variant.svgrig.json':'project.svgrig.json';
  const file=root+(step==='steps'?'answer':step)+'.json';
  const input=root+(step==='steps'?'base.svg':from);
  const verb=step==='query'?'find':'do';
  const request='node studio/cli.mjs ai art-desk/'+input+' '+verb+' art-desk/'+file;
  const options=step==='query'?'':' --out '+work.id+'-'+step+'.svgrig.json --brief';
  el('tip').textContent={
    query:work.query.points?'查改前笔触。每行依次为点号、段号、角色、路径 x 与 y、静止原画 x 与 y。':'查改前的衬纸和两块原绘色片。相同的属性在 common 中。',
    repair:'从改前工程重算局部改动，核对改后的原画、绑定和动画。',
    steps:'从静止原画重新生成'+(work.reverse?'改后':'改前')+'工程，核对基础配方。'
  }[task];
  el('command').textContent=request+options;
  el('request').textContent=printable(work[step]);
  el('recipe').href=file;
  el('recipe').download=work.id+'-'+step+'.json';
}

function run(){
  clearResult();
  const message=el('result');
  try{
    if(step==='query'){
      const info=findItems(work.before,work.query);
      const bytes=new TextEncoder().encode(JSON.stringify(info)+'\n').length;
      el('reply').textContent=printable(info);
      el('reply').hidden=false;
      message.textContent='命中 '+info.total+' 层。紧凑回执含换行共 '+bytes+' 字节。';
      return;
    }
    const original=step==='steps';
    const session=documentSession(original?work.start:work.before);
    const {draft,result}=prepareEdit(session,work[step]);
    const after=!original||work.reverse;
    if(!sameDrawing(draft.model,after?work.after:work.before))throw Error('重放结果与作品不一致，请核对原画和版本');
    el('versions').querySelector(after?'[value="draft"]':'[value="complete"]').click();
    generated=draft.model;
    el('save').disabled=false;
    message.textContent='核对通过。'+result.commands+' 条操作，创作内容与'+(after?'改后':'改前')+'稿一致。';
  }catch(error){
    message.classList.add('error');
    message.textContent=error.message;
  }
}

function costs(){
  el('costTitle').textContent=bytes?'实作成本 · UTF-8 字节':'实作成本 · Token';
  el('bytes').textContent=bytes?'看 Token':'看字节';
  el('records').replaceChildren();
  for(const [label,calls,tIn,tOut,bIn,bOut] of work.costs){
    const row=bytes?[label,calls,bIn,bOut]:[label,calls,tIn,tOut];
    const tr=el('records').insertRow();
    for(const field of row)tr.insertCell().textContent=field.toLocaleString('zh-CN');
  }
}

function credits(){
  costs();
  el('scope').textContent=work.note;
  el('origin').textContent='原作 '+work.origin+'　许可 https://openclipart.org/share　原画 SHA-256 '+work.start.source.sha256;
  el('credit').textContent=work.credit;
  el('notes').href=work.id+'/README.md';
  el('player').href=work.id+'/player.html';
  el('original').href=work.id+'/base.svg';
  el('player').textContent='播放基础稿 · '+(work.reverse?'改后':'改前')+' ↗';
  el('original').download=work.id+'.svg';
  el('movie').href=work.id+'/film.mp4';
  const source=work.movieVersion==='after'?'改后':'改前';
  el('film').textContent='看成片 · '+source;
  el('filmName').textContent=work.title+' · '+source+' · 静音';
}

function open(){
  if(dialog.open)dialog.close();
  work=cases.find(c=>c.id===location.hash.slice(1))??cases[0];
  const {start,before,after}=work;
  const animation={...start.animation,duration:before.animation.duration};
  preview.open({...work,complete:before,draft:after,start:{...start,animation}});
  buttons('examples',work.id);
  for(const key of ['title','goal','issue','fix','check'])el(key).textContent=work[key];
  el('tech').textContent=work.technique;
  el('summary').textContent=before.animation.duration.toFixed(1)+' 秒 · '+work.commands+' 条基础操作';
  for(const d of document.querySelectorAll('details'))d.open=false;
  credits();
  versionLinks();
  choose('query');
}

for(const [i,c] of cases.entries()){
  const b=document.createElement('button');
  b.value=c.id;b.onclick=()=>{location.hash=c.id;};
  for(const [tag,text] of [['span',String(i+1).padStart(2,'0')],['b',c.name],['small',c.technique]]){
    const piece=document.createElement(tag);
    piece.textContent=text;b.append(piece);
  }
  el('examples').append(b);
}
for(const b of el('tasks').children)b.onclick=()=>choose(b.value);
el('versions').addEventListener('click',versionLinks);
el('detail').onclick=()=>{
  el('versions').querySelector('[value="complete"]').click();
  if(el('focus').getAttribute('aria-pressed')==='false')el('focus').click();
  const mark=[...el('marks').children].find(b=>+b.value===work.at);
  mark.click();
  document.querySelector('.viewer').scrollIntoView({block:'nearest'});
};
// file: 页面上的相对链接可能直接打开文件。将本页已有内容交给原生下载接口。
el('original').onclick=event=>{
  event.preventDefault();
  download(new Blob([work.raw],{type:'image/svg+xml'}),event.currentTarget.download);
};
el('recipe').onclick=event=>{
  event.preventDefault();
  const data=step==='steps'?work.text:JSON.stringify(work[step]);
  download(new Blob([data],{type:'application/json'}),event.currentTarget.download);
};
el('copy').onclick=async()=>{
  const command=el('command');
  try{await navigator.clipboard.writeText(command.textContent);el('copyNote').textContent='命令已复制。';}
  catch{
    const range=document.createRange();
    range.selectNodeContents(command);
    getSelection().removeAllRanges();getSelection().addRange(range);
    el('copyNote').textContent='已选中命令。按 Ctrl+C 或 ⌘C 复制。';
  }
};
el('film').onclick=()=>{
  if(el('toggle').getAttribute('aria-label')==='暂停')el('toggle').click();
  el('filmStatus').textContent='';
  const rate=work.movieSize[2];
  movie.open({url:el('movie').href,editor:editorFor(work.movieVersion==='after'),
    rate,count:Math.round(work.after.animation.duration*rate)});
  dialog.showModal();
  video.play().catch(()=>{
    if(dialog.open)el('filmStatus').textContent='请点播放，或在作品文件中单独打开 MP4。';
  });
};
el('close').onclick=()=>dialog.close();
dialog.onclose=()=>{if(!dialog.open)movie.stop();};
el('bytes').onclick=()=>{bytes=!bytes;costs();};
el('run').onclick=run;
el('save').onclick=()=>{if(generated)download(generated,work.id+'-'+step+'.svgrig.json');};
window.addEventListener('hashchange',open);
open();
