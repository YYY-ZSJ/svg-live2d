// Index the mounted panels so dynamically available tools keep their own names.
export function mountToolSearch(input,results){
  const sidebar=input.closest('.inspector');
  function clear(){
    input.value='';
    results.hidden=true;
    results.replaceChildren();
  }
  function reveal(summary){
    clear();
    for(let d=summary.parentElement;d;d=d.parentElement){
      if(d.tagName==='DETAILS')d.open=true;
    }
    summary.focus({preventScroll:true});
    summary.scrollIntoView({block:'start'});
  }
  input.oninput=()=>{
    const term=input.value.trim().toLowerCase();
    if(!term)return clear();
    results.replaceChildren();
    for(const summary of sidebar.querySelectorAll('details>summary')){
      const panel=summary.parentElement,title=summary.textContent.trim();
      if(!(title+' '+(panel.dataset.keywords??'')).toLowerCase().includes(term))continue;
      const button=document.createElement('button');
      button.textContent=title;
      button.onclick=()=>reveal(summary);
      results.append(button);
    }
    if(!results.childElementCount)results.textContent='未找到工具，请换个关键词';
    results.hidden=false;
  };
  input.parentElement.onkeydown=e=>{
    if(e.key==='Escape'){
      e.stopPropagation();
      clear();input.focus();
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
