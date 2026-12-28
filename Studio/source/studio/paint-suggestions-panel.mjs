export function mountPaintSuggestions(host,{model,service,dispatch,select,notify}){
  const panel=document.createElement('details');
  panel.innerHTML='<summary>用已确认部件复核归属</summary><label>比对依据<select data-method><option value="color">附近实色</option><option value="context">原画视觉特征与实色</option></select></label><button data-paint>生成建议</button><fieldset><legend>选择要采用的建议</legend></fieldset><output aria-live="polite"></output><button data-apply disabled>采用勾选的建议</button>';
  host.append(panel);
  const method=panel.querySelector('select'),result=panel.querySelector('fieldset'),status=panel.querySelector('output');
  const apply=panel.querySelector('[data-apply]'),analyze=panel.querySelector('[data-paint]');
  let draft,source,revision,serial=0;
  function clear(){
    serial++;draft=null;result.querySelectorAll('div').forEach(row=>row.remove());apply.disabled=true;
    analyze.disabled=false;status.textContent='';
  }
  function refresh(){
    const m=model();if(m!==source||revision!==m.revision){clear();source=m;revision=m.revision;}
  }
  function addRow(part,original,seed){
    const row=document.createElement('div'),label=document.createElement('label'),box=document.createElement('input');
    box.type='checkbox';box.value=part.id;
    const m=part.appearanceSuggestion;
    label.append(box,part.id+' · '+original.kind+' → '+part.kind);
    row.append(label);
    for(const [title,target] of [['查看绘片',part],['查看依据 '+m.seed,seed]]){
      const button=document.createElement('button');button.textContent=title;
      button.onclick=()=>select(target.targets[0]);row.append(button);
    }
    const evidence=[];
    if(m.deltaE76!==undefined)evidence.push('色差 '+m.deltaE76);
    if(m.cosine!==undefined)evidence.push('特征相似度 '+m.cosine,'类别差值 '+m.kindMargin);
    if(m.colorSeed&&m.colorSeed!==m.seed)evidence.push('颜色依据 '+m.colorSeed);
    row.append(document.createTextNode(evidence.join(' · ')));result.append(row);
  }
  analyze.onclick=async()=>{
    refresh();clear();const request=serial;analyze.disabled=true;status.textContent='正在读取已确认部件与原画…';
    try{
      const value=await service({op:'structure.reviewPaint',method:method.value});refresh();
      if(request!==serial)return;
      const originals=new Map(model().structure.parts.map(p=>[p.id,p]));
      for(const part of value.parts){
        const m=part.appearanceSuggestion,original=originals.get(part.id),seed=originals.get(m?.seed);
        if(seed&&original&&original.kind!==part.kind)addRow(part,original,seed);
      }
      draft=value;status.textContent=result.querySelectorAll('input').length+' 个待复核绘片';
    }catch(error){if(request===serial)status.textContent=error.message;}
    finally{if(request===serial)analyze.disabled=false;}
  };
  result.onchange=()=>{apply.disabled=!result.querySelector('input:checked');};
  method.onchange=clear;
  apply.onclick=async()=>{
    refresh();if(!draft)return;
    const parts=Array.from(result.querySelectorAll('input:checked'),el=>el.value);
    try{await dispatch({op:'structure.applyPaintSuggestions',value:draft,parts});refresh();notify('已保存 '+parts.length+' 个归属候选');}
    catch(error){status.textContent=error.message;}
  };
  return refresh;
}
