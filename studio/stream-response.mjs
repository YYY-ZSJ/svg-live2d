import {defaultRoute} from './face-response.mjs';

const el=id=>document.getElementById(id);
export function reading(out,n){
  const text=Number.isFinite(n)?String(+n.toFixed(3)):'—';
  if(out.textContent!==text)out.textContent=text;
}

export function responsePanel(parameters,labels,change){
  const source=el('sourceKey'),target=el('targetKey'),list=el('activeLinks');
  let map={},links=[],readings=[];
  const fields=['inputLow','inputHigh','outputLow','outputMid','outputHigh'].map(el);
  const [start,end,low,mid,high]=fields;
  for(const [k,name] of Object.entries(labels))source.add(new Option(name,k));
  const active=()=>links.find(r=>r.target===target.value);
  function edit(){
    const id=target.value,main=map[source.value]===id,link=active();
    for(const button of list.children)button.setAttribute('aria-current',String(button.dataset.target===id));
    for(const f of [...fields,el('applyRoute'),el('reverseRoute')])f.disabled=!id;
    el('clearRoute').disabled=!link;
    el('clearRoute').textContent=main?'还原范围':'移除联动';
    el('applyRoute').textContent=link||main?'应用范围':'添加联动';
    if(!id){el('routeHelp').textContent='所有参数已分配。请先在原通道释放一个参数。';return;}
    const {input,output}=link??defaultRoute(parameters,source.value,id);
    const signed=output.length===3,{min,max}=parameters[id];
    el('middleLabel').hidden=!signed;
    [start.value,end.value]=input;
    low.value=output[0];high.value=output.at(-1);mid.value=signed?output[1]:'';
    for(const f of [start,end]){f.min=signed?-1:0;f.max=1;}
    for(const f of [low,mid,high]){f.min=min;f.max=max;}
    el('routeHelp').textContent=(signed?'输入 −1 至 1，须跨过 0':'输入 0 至 1')+'。输出 '+min+' 至 '+max+'，超出输入范围时保持端点值。';
  }
  function choose(preferred){
    const key=source.value,used=new Set(Object.values(map));
    const options=[],add=(id,prefix)=>{if(id)options.push(new Option(prefix+id,id));};
    add(map[key],'主 · ');
    for(const link of links){
      used.add(link.target);
      if(link.source===key&&link.target!==map[key])add(link.target,'联动 · ');
    }
    for(const id of Object.keys(parameters))if(!used.has(id))add(id,'＋ ');
    target.replaceChildren(...options);
    if(options.some(o=>o.value===preferred))target.value=preferred;
    edit();
  }
  function refresh(next){
    ({map,links}=next);
    list.replaceChildren();
    readings=links.map(({source:key,target:id})=>{
      const button=document.createElement('button'),out=document.createElement('output');
      button.dataset.target=id;
      button.textContent=labels[key]+' → '+id+(map[key]===id?' · 主':'');
      button.onclick=()=>{source.value=key;choose(id);};
      button.append(out);list.append(button);
      return [id,out];
    });
    el('extraCount').textContent=links.length?'已设 '+links.length+' 项':'';
    choose(target.value);
  }
  source.onchange=()=>choose();
  target.onchange=edit;
  el('reverseRoute').onclick=()=>{[low.value,high.value]=[high.value,low.value];};
  const others=()=>links.filter(r=>r.target!==target.value);
  el('clearRoute').onclick=()=>change({map,links:others()});
  el('applyRoute').onclick=()=>{
    const input=[start.valueAsNumber,end.valueAsNumber];
    const output=[low,...(el('middleLabel').hidden?[]:[mid]),high].map(f=>f.valueAsNumber);
    change({map,links:[...others(),{source:source.value,target:target.value,input,output}]});
  };
  function update(pose,inputs){
    if(!el('response').open)return;
    reading(el('sourceRead'),inputs?.[source.value]);
    reading(el('targetRead'),pose[target.value]);
    for(const [id,out] of readings)reading(out,pose[id]);
  }
  return {refresh,update};
}
