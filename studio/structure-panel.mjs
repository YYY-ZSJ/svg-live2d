export function mountStructurePanel({host,model,selected,select,dispatch,notify,preview,restore}) {
  const panel=document.createElement('details');
  panel.innerHTML='<summary>结构分析与局部确认</summary><button data-scan>从 SVG 提取候选</button><button data-load>导入视觉候选</button><button data-vision>分析本图可见部件</button><input type="file" accept=".json" hidden><label>部件<select data-part></select></label><output data-evidence></output><label>归属<select data-kind></select></label><label>逻辑父部件<input data-owner placeholder="独立部件可留空"></label><label>确认依据<input data-note></label><button data-confirm>确认归属</button><button data-reject>拒绝候选</button><label>驱动参数<input data-driver value="motion"></label><button data-preview>预览绑定</button><button data-bind>应用绑定</button><button data-return>返回文档</button>';
  host.append(panel);
  const field=k=>panel.querySelector('[data-'+k+']'),parts=field('part'),kind=field('kind'),file=panel.querySelector('[type=file]');
  for(const k of ['skin','body','face','hair','strand','clothing','accessory','unknown','background'])kind.add(new Option(k,k));
  const list=()=>model().structure?.parts??[], item=()=>list().find(p=>p.id===parts.value);
  function detail() {
    const p=item();
    field('evidence').textContent=p?[p.status,p.evidence.join(' · '),p.confirmation?.note].filter(Boolean).join(' · '):'尚无候选';
    if(p){kind.value=p.kind;field('owner').value=p.owner??'';}
    for(const k of ['confirm','reject','bind','preview'])field(k).disabled=!p;
  }
  function refresh(){
    const id=parts.value;
    parts.replaceChildren(...list().map(p=>new Option(p.id+' · '+p.kind,p.id)));
    if(list().some(p=>p.id===id))parts.value=id;
    detail();
  }
  function action(name,fn){field(name).onclick=async()=>{try{await fn();refresh();}catch(e){notify(e.message);}};}
  action('scan',()=>dispatch({op:'structure.analyze'}));action('load',()=>file.click());
  file.onchange=async()=>{try{if(file.files[0])await dispatch({op:'structure.import',value:JSON.parse(await file.files[0].text())});refresh();}catch(e){notify(e.message);}file.value='';};
  const vision=field('vision');vision.hidden=document.body.dataset.live!=='true';
  action('vision',async()=>{
    vision.disabled=true;notify('正在对当前工程运行视觉分析');
    try {
      const response=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'structure.vision',expectRevision:model().revision})});
      const value=await response.json();if(!response.ok)throw Error(value.error);
      await dispatch({op:'structure.import',value});
    } finally {vision.disabled=false;}
  });
  parts.onchange=()=>{detail();if(item())select(item().targets[0]);};
  action('confirm',()=>dispatch({op:'structure.confirm',id:parts.value,value:{kind:kind.value,owner:field('owner').value||null},note:field('note').value}));
  action('reject',()=>dispatch({op:'structure.reject',id:parts.value,note:field('note').value}));
  const proposal=()=>({op:'structure.bind',id:parts.value,parameter:field('driver').value});
  action('preview',()=>preview(proposal()));action('bind',()=>dispatch(proposal()));action('return',restore);
  panel.ontoggle=()=>{if(panel.open){const current=list().find(p=>p.targets.includes(selected()));if(current)parts.value=current.id;detail();}};
  refresh();return refresh;
}
