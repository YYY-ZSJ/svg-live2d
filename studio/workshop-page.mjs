import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {download} from './stream-view.mjs';
import {workshopPreview,workshopRequest} from './workshop-preview.mjs';

const el=id=>document.getElementById(id);
const entries=JSON.parse(el('cases').textContent),preview=workshopPreview();
const input=el('change'),result=el('result');
let current,draft;

function message(text,failed=false){
  result.classList.toggle('error',failed);
  result.textContent=text;
}

function reset(){
  draft=undefined;
  el('save').disabled=true;
  preview.change();
  message('每次试算都从成稿开始，可随时切回原稿。');
}

function edit(){
  try{
    const request=workshopRequest(current,JSON.parse(input.value));
    const task=prepareEdit(documentSession(current.complete),request);
    if(!task.result.changed)throw Error('没有改变工程。请调整数值或时刻。');
    const {reimport}=task.result;
    const shown=reimport&&request.times?.includes(current.at)?current.at:request.times?.[0];
    const at=shown??task.cues[0]?.at??(request.keys?task.times[0]:current.at);
    preview.change(task.draft.model,at);
    draft=task.draft.model;
    el('save').disabled=false;
    const issue=reimport?.coverage?.rows[0];
    const tip=issue?issue.target+' · '+issue.reason+'。请查看动作中段和回程。':'切回「成稿」可在同一时刻比较。';
    message('试算完成，共 '+task.result.commands+' 条操作。'+tip);
  }catch(error){
    reset();
    message((error.at?error.at+'　':'')+(error instanceof SyntaxError?'JSON 格式有误。':'')+error.message,true);
  }
}

async function copy(text,node,feedback){
  try{
    await navigator.clipboard.writeText(text);
    feedback.textContent='已复制。';
  }catch{
    if(node===input){node.focus();node.select();}
    else{
      const range=document.createRange(),selection=getSelection();
      range.selectNodeContents(node);selection.removeAllRanges();selection.addRange(range);
    }
    feedback.textContent='已选中文字。按 Ctrl+C 或 ⌘C 复制。';
  }
}

function files({id,base,paired,steps,credit,revision}){
  const links={editor:'editor.html',player:'player.html',project:'project.svgrig.json',answer:'answer.json',original:base};
  if(paired)links.posed='open.svg';
  if(revision)links.revision=revision.source.name;
  if(credit)links.credit='README.md';
  for(const [key,value] of Object.entries(links))el(key).href=id+'/'+value;
  el('original').textContent=base.endsWith('.svg')?'原始画稿':'起步工程';
  el('posed').hidden=!paired;
  el('revision').hidden=!revision;
  el('credit').hidden=!credit;
  el('credit').textContent=credit??'';
  el('recipe').textContent=JSON.stringify(steps,null,2);
  const root='workshop/'+id+'/';
  el('command').textContent='node source/studio/cli.mjs ai '+root+base+' do '+root+'answer.json'+
    ' --out '+id+'.svgrig.json --html '+id+'.html --sheet '+id+'.png --audit --brief';
  el('method').querySelector('details').open=false;
}

function open(entry){
  current=entry;
  preview.open(entry);
  for(const b of el('examples').children)b.setAttribute('aria-pressed',b.value===entry.id);
  el('tech').textContent=entry.technique;
  el('summary').textContent='1 份配方　·　'+entry.commands+' 条操作';
  el('title').textContent=entry.title;
  el('goal').textContent=entry.goal;
  el('alternate').hidden=!entry.alternate;
  el('alternate').textContent=entry.alternate?.label??'';
  el('tip').textContent=entry.guide;
  input.value=JSON.stringify(entry.patch,null,2).replace(/\[\s+([\d.-]+),\s+([\d.-]+)\s+\]/g,'[$1, $2]');
  input.defaultValue=input.value;
  el('notice').textContent='';
  reset();
  files(entry);
}

for(const key of ['editor','player']){
  const link=el(key);
  link.title='在成稿里打开当前时刻';
  preview.linkTime(link);
}

for(const [i,entry] of entries.entries()){
  const button=document.createElement('button');
  button.value=entry.id;
  for(const [tag,text] of [['span',String(i+1).padStart(2,'0')],['b',entry.name],['small',entry.technique]]){
    const child=document.createElement(tag);
    child.textContent=text;button.append(child);
  }
  button.onclick=()=>{
    location.hash=entry.id;
    route();
  };
  el('examples').append(button);
}
input.oninput=reset;
el('apply').onclick=edit;
el('alternate').onclick=()=>{
  const {guide,patch}=current.alternate;
  el('tip').textContent=guide;
  input.value=JSON.stringify(patch,null,2);
  edit();
};
el('reset').onclick=()=>{
  el('tip').textContent=current.guide;
  input.value=input.defaultValue;
  reset();
};
el('save').onclick=()=>{if(draft)download(draft,current.id+'-edit.svgrig.json');};
el('copy').onclick=()=>copy(el('command').textContent,el('command'),el('notice'));
el('copyPatch').onclick=()=>copy(input.value,input,result);

function route(){
  const selected=entries.find(e=>e.id===location.hash.slice(1))??entries[0];
  if(selected!==current)open(selected);
}
window.addEventListener('hashchange',route);
route();
