// Use the controls in the current document. Avoid indexing option lists, project
// names and values typed by the artist as if they were names of tools.
const normalized=s=>s.normalize('NFKC').toLowerCase();
const caption=el=>[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join(' ').trim();

function resultsFor(sidebar,modelTools,query){
  const words=normalized(query).split(/\s+/),rows=[],seen=new Set();
  const exact=words.join(' ');
  function add(target,title,panel,heading,modelKind){
    if(!target||!title)return;
    const own=normalized(title),tags=normalized(panel.dataset.keywords??'');
    if(!words.some(w=>own.includes(w)||tags.includes(w)))return;
    if(panel.closest('.tool-finder,svg,[role=dialog],dialog'))return;
    const hidden=target.closest('[hidden]');
    if(hidden&&!hidden.dataset.modelTool)return;
    const owner=panel.parentElement.closest('details,fieldset');
    const category=modelKind?'建模类别':owner?.querySelector(':scope > summary,:scope > legend')?.textContent.trim()??'';
    const info=normalized(category);
    if(!words.every(w=>own.includes(w)||tags.includes(w)||info.includes(w)))return;
    const direct=words.every(w=>own.includes(w));
    const rank=own===exact?0:tags.split(' ').includes(exact)?1:direct?2:3;
    const name=direct||!tags.includes(exact)?title:query+' · '+title;
    const subtype=target.closest('[data-model-tool^="constraint:"]');
    const route=modelKind??(hidden??subtype)?.dataset.modelTool;
    rows.push({target,title:name,category,route,score:rank*2+(heading?0:1)});
  }
  if(modelTools)for(const opt of modelTools.kind.options)
    add(modelTools.kind,opt.text,modelTools.kind,true,opt.value);
  for(const el of sidebar.querySelectorAll('details>summary,fieldset>legend,label,button,input[aria-label],textarea[aria-label],select[aria-label]')){
    const target=el.tagName==='LABEL'?el.control:el;
    if(!target||seen.has(target)||target.type==='hidden')continue;
    seen.add(target);
    const heading=el.tagName==='SUMMARY'||el.tagName==='LEGEND';
    const title=caption(el)||target.getAttribute('aria-label')||target.title;
    add(target,title,heading?target.parentElement:target,heading);
  }
  return rows.sort((a,b)=>a.score-b.score);
}

export function mountToolSearch(input,results,modelTools,notify){
  const sidebar=input.closest('.inspector');
  function clear(){
    input.value='';results.hidden=true;results.replaceChildren();
  }
  function reveal(row){
    clear();
    try{
      let target=row.target;
      if(row.route)target=modelTools.open(row.route)??target;
      for(let d=target.closest('details');d;d=d.parentElement.closest('details'))d.open=true;
      if(!target.getClientRects().length){
        notify('此操作需要先选择相应对象，请核对当前选项');
        target=target.closest('[hidden]')?.parentElement.closest('details')?.querySelector('summary');
      }
      if(!target)return;
      if(!target.matches('input,textarea,select,button,summary'))target.tabIndex=-1;
      target.focus({preventScroll:true});target.scrollIntoView({block:'center'});
      if(target.disabled)notify('当前条件下无法使用此操作，请检查选区和已有绑定');
    }catch(e){notify(e.message);}
  }
  input.oninput=()=>{
    const term=input.value.trim();
    if(!term)return clear();
    results.replaceChildren();
    for(const row of resultsFor(sidebar,modelTools,term)){
      const button=document.createElement('button');
      button.textContent=row.title;
      if(row.category){
        const path=document.createElement('small');path.textContent=row.category;button.append(path);
      }
      button.onclick=()=>reveal(row);
      results.append(button);
    }
    if(!results.childElementCount)results.textContent='未找到工具，请换个关键词';
    results.hidden=false;
  };
  for(const shortcut of input.parentElement.querySelectorAll('.quick-tools button')){
    shortcut.onclick=()=>{
      input.value=shortcut.textContent;
      input.oninput();input.focus();input.select();
    };
  }
  input.parentElement.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229)return;
    if(e.key==='Escape'){
      e.preventDefault();e.stopPropagation();clear();input.focus();
    }else if(e.target===input&&e.key==='Enter'){
      e.preventDefault();results.querySelector('button')?.click();
    }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();
      const next=e.target===input?results.querySelector('button'):
        e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling;
      (next??input).focus();
    }
  };
}
