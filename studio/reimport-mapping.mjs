const names=s=>s.split(/[,，]/).map(id=>id.trim()).filter(Boolean);

export function layerMappings(text){
  const mapped=new Map(),regroup=new Map(),originals=new Set(),taken=new Set();
  for(const line of text.split(/\n/).filter(s=>s.trim())){
    const parts=line.split('='),old=parts[1]?.trim(),fresh=names(parts[0]);
    if(parts.length!==2||!old||!fresh.length)throw Error('请按「新 ID = 原 ID」填写映射 '+line);
    if(originals.has(old))throw Error('原 ID 已有映射，多层重组请用逗号写在同一行 '+old);
    originals.add(old);
    for(const id of fresh){
      if(taken.has(id))throw Error('重复映射 '+id);
      taken.add(id);
    }
    if(fresh.length===1)mapped.set(fresh[0],old);
    else regroup.set(old,fresh);
  }
  return {remap:Object.fromEntries(mapped),regroup:Object.fromEntries(regroup)};
}

export function conflictActions(container,{append,keep,accept,review}){
  container.innerHTML=`<label>待处理的原图层<select data-old></select></label>
    <label>匹配的新图层，可多选相邻层<select multiple size="4" data-new></select></label>
    <button data-map>重映射并复查</button>
    <button data-keep>保留这一层并复查</button>
    <button data-confirm>接受变化并复查</button>`;
  const old=container.querySelector('[data-old]'),fresh=container.querySelector('[data-new]');
  const map=container.querySelector('[data-map]'),confirm=container.querySelector('[data-confirm]');
  const choices=()=>Array.from(fresh.selectedOptions,o=>o.value);
  let conflicts=[];
  function update(){
    const {missing,requiresRefs}=conflicts[old.selectedIndex]??{};
    confirm.disabled=!!(missing||requiresRefs);map.disabled=!missing||!choices().length;
  }
  old.onchange=fresh.onchange=update;
  map.onclick=()=>{append(choices().join(', ')+' = '+old.value);review();};
  container.querySelector('[data-keep]').onclick=()=>{keep(old.value);review();};
  confirm.onclick=()=>{accept(old.value);review();};
  return diff=>{
    conflicts=diff.conflicts;container.hidden=!conflicts.length;
    old.replaceChildren();fresh.replaceChildren();
    if(!conflicts.length)return;
    for(const c of conflicts)old.add(new Option(c.id+' · '+c.reason,c.id));
    for(const id of [...diff.added,...diff.automatic])fresh.add(new Option(id,id));
    update();
  };
}
