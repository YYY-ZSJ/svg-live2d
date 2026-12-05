export function mountDynamicsPanel({host,model,dispatch,notify}) {
  host.innerHTML='<details><summary>物理组与输入混合</summary><label>物理组<select data-pg="group"></select></label>'+
    '<label>组 ID<input data-pg="id"></label><label>名称<input data-pg="label"></label>'+
    '<label><input type="checkbox" data-pg="enabled">启用本组</label><label>组强度<input type="number" data-pg="strength" min="0" max="1" step=".05"></label>'+
    '<label>强度参数（0 到 1）<select data-pg="strengthParameter"></select></label><div data-pg="rows"></div>'+
    '<button data-pg="add">添加输入</button> <button data-pg="save">保存物理组</button> <button data-pg="delete">移除组</button>'+
    '<p data-pg="outputs"></p></details>';
  const el=k=>host.querySelector('[data-pg="'+k+'"]'),pane=host.firstElementChild,rows=el('rows');
  const names=()=>Object.entries(model().rig.parameters);
  function options(select,entries){
    const before=select.value;select.replaceChildren(...entries.map(([id,label])=>new Option(label,id)));
    if(entries.some(([id])=>id===before))select.value=before;
  }
  function add(input={}){
    const row=document.createElement('fieldset');
    row.innerHTML='<label>输入参数<select data-pi="parameter"></select></label><label>增益<input type="number" step="any" data-pi="gain"></label>'+
      '<label>中心值（留空用参数默认）<input type="number" step="any" data-pi="center"></label>'+
      '<label><input type="checkbox" data-pi="normalized">按中心两侧分别归一化</label><button data-pi="remove">移除此输入</button>';
    const get=k=>row.querySelector('[data-pi="'+k+'"]');
    options(get('parameter'),names().map(([id,p])=>[id,p.label??id]));if(input.parameter)get('parameter').value=input.parameter;
    get('gain').value=input.gain??1;get('center').value=input.center??'';get('normalized').checked=Boolean(input.normalized);
    get('remove').onclick=()=>row.remove();rows.append(row);
  }
  function read(row){
    const get=k=>row.querySelector('[data-pi="'+k+'"]'),c=get('center');
    return {parameter:get('parameter').value,gain:get('gain').valueAsNumber,...(c.value!==''?{center:c.valueAsNumber}:{}),normalized:get('normalized').checked};
  }
  function show(){
    const rig=model().rig,g=rig.physicsGroups?.find(x=>x.id===el('group').value);
    el('id').value=g?.id??'';el('label').value=g?.label??'';el('enabled').checked=g?.enabled??true;el('strength').value=g?.strength??1;
    options(el('strengthParameter'),[['','固定强度'],...names().filter(([,p])=>p.min>=0&&p.max<=1).map(([id,p])=>[id,p.label??id])]);
    el('strengthParameter').value=g?.strengthParameter??'';
    rows.replaceChildren();for(const input of g?.inputs??[{}])add(input);
    const outputs=g?(rig.physics??[]).filter(s=>s.group===g.id).map(s=>s.target):[];
    el('outputs').textContent=outputs.length?'输出对象 '+outputs.join('、'):'可在「跟随惯性」中为 SVG 对象选择此组。';
  }
  let revision;
  function refresh(force=false){
    if(!pane.open||!force&&revision===model().revision)return;
    revision=model().revision;
    options(el('group'),[['','新物理组'],...(model().rig.physicsGroups??[]).map(g=>[g.id,g.label])]);show();
  }
  const act=(k,fn)=>el(k).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};
  act('save',async()=>{
    const id=el('id').value.trim(),label=el('label').value.trim()||id;
    await dispatch({op:'physics-group',id,label,enabled:el('enabled').checked,strength:el('strength').valueAsNumber,
      strengthParameter:el('strengthParameter').value||null,inputs:[...rows.children].map(read)});
    refresh(true);el('group').value=id;show();
  });
  act('delete',()=>dispatch({op:'physics-group-remove',id:el('group').value}));
  el('group').onchange=show;el('add').onclick=()=>add();pane.ontoggle=()=>refresh();return refresh;
}
