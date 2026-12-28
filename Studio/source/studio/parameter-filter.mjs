export function addParameterFilter(box,rig){
  const previous=box.querySelector('select')?.value,query=box.querySelector('input[type=search]')?.value??'';
  box.replaceChildren();
  const groups=rig.parameterGroups??[];
  if(!groups.length&&Object.keys(rig.parameters).length<10)return;
  const field=document.createElement('div'),select=document.createElement('select'),search=document.createElement('input');
  field.className='field parameter-filter';
  select.setAttribute('aria-label','按分组显示参数');select.id='parameterGroup';
  select.append(new Option('全部参数',''),...groups.map(g=>new Option(g.label,g.id)));
  if(groups.some(g=>g.id===previous))select.value=previous;
  search.type='search';search.placeholder='搜索参数';search.value=query;search.id='parameterQuery';
  search.setAttribute('aria-label',search.placeholder);field.append(select,search);box.append(field);
  function filter(){
    const members=groups.find(g=>g.id===select.value)?.members,term=search.value.trim().toLowerCase();
    for(const row of box.querySelectorAll('.param')){
      const id=row.dataset.parameter;
      row.hidden=!!(members&&!members.includes(id)||term&&!(id+' '+row.querySelector('label').textContent).toLowerCase().includes(term));
    }
  }
  select.onchange=search.oninput=filter;
  return filter;
}
