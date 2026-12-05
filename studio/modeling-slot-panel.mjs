const tag=(kind,text)=>{const e=document.createElement(kind);if(text)e.textContent=text;return e;};
const field=(host,label,el)=>{const row=tag('label',label);el.setAttribute('aria-label',label);row.append(el);host.append(row);return el;};

export function mountSlotEditor(host,{index,selected,dispatch,notify,onSave}){
  const panel=tag('fieldset');panel.append(tag('legend','编辑插槽附件'));host.append(panel);
  const name=field(panel,'插槽 ID',tag('input')),key=field(panel,'附件选项名',tag('input')),target=field(panel,'附件 SVG 对象 ID',tag('input'));
  const pick=tag('button','采用画布所选对象'),add=tag('button','加入插槽选项'),list=tag('ul'),save=tag('button','保存附件插槽');
  panel.append(pick,add,list,save);let choices=new Map(),item=null;
  function view(){
    list.replaceChildren();
    for(const [k,id] of choices){
      const row=tag('li',k+' → '+id+' '),remove=tag('button','移除选项');
      remove.onclick=()=>{choices.delete(k);view();};row.append(remove);list.append(row);
    }
  }
  pick.onclick=()=>{target.value=selected()??'';};
  add.onclick=()=>{
    if(!key.value||!index().has(target.value)){notify('请输入选项名并指定存在的 SVG 对象');return;}
    choices.set(key.value,target.value);key.value='';view();
  };
  save.onclick=async()=>{
    try{
      const id=name.value,active=choices.has(item?.active)?item.active:choices.keys().next().value;
      await dispatch({op:'slot.set',value:{...item,id,active,choices:Object.fromEntries(choices)}});onSave(id);
    }catch(e){notify(e.message);}
  };
  return (kind,next)=>{
    panel.hidden=kind!=='slot';if(panel.hidden||item===next)return;
    item=next;name.value=item?.id??'';key.value='';target.value=selected()??'';choices=new Map(Object.entries(item?.choices??{}));view();
  };
}
