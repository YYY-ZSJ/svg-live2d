const tag=(kind,text)=>{const e=document.createElement(kind);if(text)e.textContent=text;return e;};
const option=id=>new Option(id,id);
function field(host,title,e){const label=tag('label',title);e.setAttribute('aria-label',title);label.append(e);host.append(label);return e;}
function replace(select,options,preferred){
  select.replaceChildren(...options);
  if([...select.options].some(o=>o.value===preferred))select.value=preferred;
}

export function mountOutfitPanel(host,{model,dispatch,notify,observe,onSave}){
  const slotBox=tag('fieldset');slotBox.append(tag('legend','插槽附件'));
  const slotChoice=field(slotBox,'基础附件',tag('select')),switchSlot=tag('button','切换基础附件'),live=tag('output');
  live.setAttribute('aria-label','实际附件');slotBox.append(switchSlot,live);
  const panel=tag('fieldset');panel.append(tag('legend','套装与组合穿戴'));
  const id=field(panel,'套装 ID',tag('input')),slot=field(panel,'替换插槽',tag('select'));
  const from=field(panel,'原插槽选项',tag('select')),to=field(panel,'换为附件',tag('select'));
  const add=tag('button','加入附件替换'),entries=tag('ul'),save=tag('button','保存套装');
  const stack=tag('ol'),wear=tag('button','穿上此套装'),clear=tag('button','脱下全部套装');
  const stackLabel=tag('p','穿戴顺序');panel.append(add,entries,save,stackLabel,stack,wear,clear);host.append(slotBox,panel);
  let rules=new Map(),activeItem=null,editing=null;
  const run=fn=>async()=>{try{await fn();}catch(e){notify(e.message);}};
  function slots(){return model().rig.slots??[];}
  function choices(){
    const selected=slots().find(s=>s.id===slot.value),keys=Object.keys(selected?.choices??{});
    replace(from,[new Option('所有选项',''),...keys.map(option)],'');replace(to,keys.map(option));
    add.disabled=!selected;
  }
  slot.onchange=choices;
  function drawRules(){
    entries.replaceChildren();
    for(const [name,rule] of rules){
      const keys=typeof rule==='string'?[[null,rule]]:Object.entries(rule);
      for(const [choice,replacement] of keys){
        const line=tag('li',name+' · '+(choice??'所有选项')+' → '+replacement+' '),drop=tag('button','移除替换');
        drop.onclick=()=>{if(choice===null)rules.delete(name);else{
          const rest=Object.entries(rule).filter(([k])=>k!==choice);if(rest.length)rules.set(name,Object.fromEntries(rest));else rules.delete(name);}
          drawRules();};
        line.append(drop);entries.append(line);
      }
    }
  }
  add.onclick=()=>{
    if(!slot.value||to.selectedIndex<0)return;
    if(from.selectedIndex===0)rules.set(slot.value,to.value);
    else{const old=rules.get(slot.value);rules.set(slot.value,{...(typeof old==='object'?old:{}),[from.value]:to.value});}
    drawRules();
  };
  save.onclick=run(async()=>{await dispatch({op:'outfit.set',value:{...editing,id:id.value,choices:Object.fromEntries(rules)}});onSave(id.value);});
  function use(ids){return dispatch({op:'outfit.use',ids});}
  wear.onclick=run(async()=>{if(!editing)throw Error('请先保存套装');const ids=model().rig.outfitStack??[];await use([...ids.filter(x=>x!==editing.id),editing.id]);});
  clear.onclick=run(()=>use([]));
  function drawStack(){
    const ids=model().rig.outfitStack??[];stack.replaceChildren();clear.disabled=!ids.length;
    for(const [i,name] of ids.entries()){
      const row=tag('li',name+' ');stack.append(row);
      for(const [title,step] of [['提前穿戴',-1],['推后穿戴',1],['脱下',0]]){
        const b=tag('button',title);b.disabled=i+step<0||i+step>=ids.length;b.onclick=run(()=>{
          const next=ids.filter(v=>v!==name);if(step)next.splice(i+step,0,name);return use(next);
        });row.append(b);
      }
    }
  }
  switchSlot.onclick=run(()=>dispatch({op:'slot.select',id:activeItem.id,choice:slotChoice.value}));
  function updateReport(report){
    if(slotBox.hidden)return;
    const v=report?.modeling?.slotDetails?.[activeItem.id];if(!v)return;
    const line='当前 '+v.choice+(v.outfit?' · 套装 '+v.outfit:'');if(live.textContent!==line)live.textContent=line;
  }
  return {
    refresh(kind,item){
      activeItem=item;slotBox.hidden=kind!=='slot'||!item;panel.hidden=kind!=='outfit';
      if(!slotBox.hidden){replace(slotChoice,Object.keys(item.choices).map(option),item.active);updateReport(observe());}
      if(panel.hidden)return;
      if(editing!==item){editing=item;rules=new Map(Object.entries(item?.choices??{}));id.value=item?.id??'';drawRules();}
      const keep=slot.value;replace(slot,slots().map(s=>option(s.id)),keep);choices();wear.disabled=!item;drawStack();
    },observe:updateReport
  };
}
