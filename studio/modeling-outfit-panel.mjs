import {outfitPreview} from './outfit-activation.mjs';

const tag=(kind,text)=>{const e=document.createElement(kind);if(text)e.textContent=text;return e;};
const option=id=>new Option(id,id);
function field(host,title,e){const label=tag('label',title);e.setAttribute('aria-label',title);label.append(e);host.append(label);return e;}
function replace(select,options,preferred){
  select.replaceChildren(...options);
  if([...select.options].some(o=>o.value===preferred))select.value=preferred;
}

function describe(plan){
  const entries=values=>Object.entries(values).map(([id,items])=>id+'（'+items.join(' → ')+'）').join('、');
  return ['生效顺序 '+(plan.stack.join(' → ')||'基础装'),
    plan.required.length?'自动穿戴 '+plan.required.join('、'):'',
    Object.keys(plan.sharedBones).length?'共享骨 '+entries(plan.sharedBones):'',
    Object.keys(plan.overlappingSlots).length?'多套装修改同一槽，按顺序匹配 '+entries(plan.overlappingSlots):'',
    plan.activeBones.length?'生效骨骼 '+plan.activeBones.length+' 根':'',
    plan.activeConstraints.length?'生效约束 '+plan.activeConstraints.join('、'):'',
    plan.activePhysics.length?'生效惯性 '+plan.activePhysics.join('、'):'',
    plan.activePendulums.length?'生效摆链 '+plan.activePendulums.join('、'):''].filter(Boolean).join('\n');
}

export function mountOutfitPanel(host,{model,dispatch,notify,observe,onSave}){
  const slotBox=tag('fieldset');slotBox.append(tag('legend','插槽附件'));
  const slotChoice=field(slotBox,'基础附件',tag('select')),switchSlot=tag('button','切换基础附件'),live=tag('output');
  live.setAttribute('aria-label','实际附件');slotBox.append(switchSlot,live);
  const panel=tag('fieldset');
  panel.dataset.modelTool='outfit';panel.dataset.keywords='皮肤 叠穿 换装';
  panel.append(tag('legend','套装与组合穿戴'));
  const id=field(panel,'套装 ID',tag('input')),slot=field(panel,'替换插槽',tag('select'));
  const from=field(panel,'原插槽选项',tag('select')),to=field(panel,'换为附件',tag('select'));
  const add=tag('button','加入附件替换'),entries=tag('ul'),save=tag('button','保存套装');
  const matchBase=field(panel,'始终匹配基础选项（同槽后穿优先）',tag('input'));matchBase.type='checkbox';
  const activation={};
  for(const [key,title] of [['bones','专属骨'],['constraints','专属约束'],['physics','专属惯性'],['pendulums','专属摆链'],['requires','依赖套装']]){
    const box=field(panel,title+'（ID 以逗号分隔）',tag('input'));activation[key]=box;
  }
  const group=field(panel,'互斥组名（可留空）',tag('input')),status=tag('output');
  status.setAttribute('aria-label','穿戴依赖与冲突');status.style.whiteSpace='pre-wrap';
  const stack=tag('ol'),preview=tag('button','检查组合'),wear=tag('button','穿上此套装'),clear=tag('button','脱下全部套装');
  const stackLabel=tag('p','穿戴顺序');panel.append(add,entries,save,stackLabel,stack,preview,wear,clear);host.append(slotBox,panel);
  panel.append(status);
  let rules=new Map(),activeItem=null,editing=null;
  const run=fn=>async()=>{try{await fn();}catch(e){notify(e.message);}};
  function slots(){return model().rig.slots??[];}
  function choices(){
    const selected=slots().find(s=>s.id===slot.value),keys=Object.keys(selected?.choices??{});
    replace(from,[new Option('所有选项',''),...keys.map(option)],'');replace(to,keys.map(option));
    add.disabled=!selected;
    to.add(new Option('隐藏附件',''));
  }
  slot.onchange=choices;
  function drawRules(){
    entries.replaceChildren();
    for(const [name,rule] of rules){
      const keys=rule===null||typeof rule==='string'?[[null,rule]]:Object.entries(rule);
      for(const [choice,replacement] of keys){
        const line=tag('li',name+' · '+(choice??'所有选项')+' → '+(replacement??'隐藏附件')+' '),drop=tag('button','移除替换');
        drop.onclick=()=>{if(choice===null)rules.delete(name);else{
          const rest=Object.entries(rule).filter(([k])=>k!==choice);if(rest.length)rules.set(name,Object.fromEntries(rest));else rules.delete(name);}
          drawRules();};
        line.append(drop);entries.append(line);
      }
    }
  }
  add.onclick=()=>{
    if(!slot.value||to.selectedIndex<0)return;
    const replacement=to.selectedIndex===to.length-1?null:to.value;
    if(from.selectedIndex===0)rules.set(slot.value,replacement);
    else{const old=rules.get(slot.value);rules.set(slot.value,{...(typeof old==='object'?old:{}),[from.value]:replacement});}
    drawRules();
  };
  save.onclick=run(async()=>{
    const value={...editing,id:id.value,choices:Object.fromEntries(rules)};
    if(editing?.id!==value.id&&model().rig.outfits?.some(o=>o.id===value.id))throw Error('套装 ID 已存在，请选中原套装编辑');
    if(matchBase.checked)value.matchBase=true;
    else delete value.matchBase;
    if(group.value.trim())value.exclusive=group.value.trim();
    else delete value.exclusive;
    for(const [name,box] of Object.entries(activation)){
      if(box.value.trim())value[name]=box.value.split(/[,，]/).map(s=>s.trim());
      else delete value[name];
    }
    await dispatch({op:'outfit.set',value});onSave(id.value);
  });
  function check(ids){
    try{return outfitPreview(model().rig,ids);}
    catch(error){status.textContent=error.message;throw error;}
  }
  function use(ids){
    check(ids);
    return dispatch({op:'outfit.use',ids});
  }
  function combination(){
    if(!editing)throw Error('请先保存套装');
    const ids=model().rig.outfitStack??[];
    return [...ids.filter(x=>x!==editing.id),editing.id];
  }
  preview.onclick=run(()=>{status.textContent='预检 · 尚未穿戴\n'+describe(check(combination()));});
  wear.onclick=run(()=>use(combination()));
  clear.onclick=run(()=>use([]));
  function drawStack(){
    status.textContent=describe(outfitPreview(model().rig));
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
    const line='当前 '+(v.choice??'隐藏附件')+(v.outfit?' · 套装 '+v.outfit:'');if(live.textContent!==line)live.textContent=line;
  }
  return {
    refresh(kind,item){
      activeItem=item;slotBox.hidden=kind!=='slot'||!item;panel.hidden=kind!=='outfit';
      if(!slotBox.hidden){replace(slotChoice,Object.keys(item.choices).map(option),item.active);updateReport(observe());}
      if(panel.hidden)return;
      if(editing!==item){editing=item;rules=new Map(Object.entries(item?.choices??{}));id.value=item?.id??'';
        group.value=item?.exclusive??'';matchBase.checked=!!item?.matchBase;
        for(const [name,box] of Object.entries(activation))box.value=item?.[name]?.join(', ')??'';
        drawRules();}
      const keep=slot.value;replace(slot,slots().map(s=>option(s.id)),keep);choices();preview.disabled=wear.disabled=!item;drawStack();
    },observe:updateReport
  };
}
