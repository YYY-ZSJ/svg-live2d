export function mountInfluencePanel(panel,{model,dispatch,notify}){
  const box=document.createElement('fieldset');panel.append(box);
  box.dataset.modelTool='form';
  box.innerHTML='<legend>组合修正影响范围</legend><label>参数轴<select aria-label="修正影响参数轴"></select></label>';
  const select=box.querySelector('select');
  const fields=['影响起点','完全生效值','影响终点'].map(text=>{
    const row=document.createElement('label'),input=document.createElement('input');
    input.type='number';input.step='any';input.setAttribute('aria-label',text);
    row.textContent=text;row.append(input);box.append(row);return input;
  });
  let item;
  function show(){
    const a=item?.axes.find(a=>a.parameter===select.value);
    if(!a)return;
    const p=model().rig.parameters[a.parameter],values=a.influence??[p.min,p.default??Math.max(p.min,Math.min(p.max,0)),p.max];
    fields.forEach((f,i)=>{f.min=p.min;f.max=p.max;f.value=values[i];});
  }
  select.onchange=show;
  for(const [label,clear] of [['设置影响范围',false],['清除轴影响范围',true]]){
    const button=document.createElement('button');button.type='button';button.textContent=label;box.append(button);
    button.onclick=async()=>{
      try{await dispatch({op:'form.influence',id:item.id,parameter:select.value,range:clear?null:fields.map(f=>f.valueAsNumber)});}
      catch(error){notify(error.message);}
    };
  }
  return (kind,current)=>{
    box.hidden=kind!=='form'||!current;if(box.hidden)return;
    const prior=select.value;item=current;
    select.replaceChildren(...item.axes.map(a=>new Option(a.parameter,a.parameter)));
    if(item.axes.some(a=>a.parameter===prior))select.value=prior;show();
  };
}
