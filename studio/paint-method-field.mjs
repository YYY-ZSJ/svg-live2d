export function paintMethodField(checkbox){
  const label=document.createElement('label'),select=document.createElement('select');
  label.append('材质依据',select);select.add(new Option('单个绘片','paint'));select.add(new Option('绘片及相邻边界','adjacent'));
  checkbox.closest('label').after(label);
  const update=()=>{select.disabled=!checkbox.checked;};
  checkbox.addEventListener('change',update);update();
  return {
    value:()=>checkbox.checked&&(select.value==='adjacent'?'adjacent':true),
    restore(record){checkbox.checked=!!record;select.value=record?.context==='visible-paint-shared-borders'?'adjacent':'paint';update();}
  };
}
