export function mountCurveSourcePanel(panel,{index,selected,dispatch,notify,draft,onSave}){
  const box=document.createElement('fieldset');
  box.dataset.modelTool='curve';box.dataset.keywords='发丝 头发 曲线';
  box.innerHTML='<legend>原画中线与绘制表面</legend><label>中线来源<select aria-label="原画中线来源"></select></label><label>曲线绘制对象<input aria-label="曲线绘制对象"></label><button type="button">采用画布选择</button><button type="button">沿中线拟合全部笔触</button><label><input type="checkbox" aria-label="连续材料">主束和子束同属一块完整材质</label><button type="button">保存曲线的材料归属</button>';
  panel.append(box);
  const source=box.querySelector('select'),target=box.querySelector('input'),[pick,fit,bind]=box.querySelectorAll('button'),continuous=box.querySelector('[type=checkbox]');
  function valueFromDraft(){
    const value={...draft().value,target:target.value};
    if(continuous.checked)value.sheet={...value.sheet,material:'continuous'};else delete value.sheet;
    return value;
  }
  pick.onclick=()=>{target.value=selected()??'';};
  bind.onclick=async()=>{
    try{const value=valueFromDraft();await dispatch({op:'curve.set',value});onSave(value.id);}
    catch(e){notify(e.message);}
  };
  fit.onclick=async()=>{
    try{
      const value=valueFromDraft();
      if(!value.target||!source.value)throw Error('请选择包含原画中线的对象和需要形变的绘制表面');
      await dispatch({op:'curve.fromSpine',spineSource:source.value,fit:true,value});onSave(value.id);
    }catch(e){notify(e.message);}
  };
  return (kind,item)=>{
    box.hidden=kind!=='curve';if(box.hidden)return;
    const prior=source.value,ids=[...index()].filter(([,n])=>n[1]['data-spine']).map(([id])=>id);
    source.replaceChildren(...ids.map(id=>new Option(id,id)));
    source.value=[item?.spineSource,item?.target,selected(),prior,ids[0]].find(id=>ids.includes(id))??'';
    target.value=item?.target??selected()??'';continuous.checked=Boolean(item?.sheet);fit.disabled=!ids.length;
  };
}
