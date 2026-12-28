function pairAt(form,axis){
  const times=form.axes[axis].keys;
  if(times.length<2)throw Error('首尾相接需要两个不同的轴值');
  return [times[0],times.at(-1)];
}

export function closeSeam(form,axis){
  const [first,last]=pairAt(form,axis);
  const start=form.keys.filter(k=>k.at[axis]===first);
  if(!start.length)throw Error('请在第一个轴值上先制作关键形');
  const other=form.keys.filter(k=>k.at[axis]!==last);
  const copied=structuredClone(start);
  for(const key of copied)key.at[axis]=last;
  return {...form,keys:[...other,...copied]};
}

export function mountInterpolationPanel({host,model,dispatch,preview,restore,notify}){
  const box=document.createElement('details');
  box.innerHTML=`<summary>循环参数与弧形插值</summary>
    <label>参数<select data-input></select></label>
    <label><input type="checkbox" data-cycle>在值域首尾循环</label>
    <small>跨界使用短路径。直接从最小值到最大值可转一整圈。</small>
    <button data-param>应用循环设置</button>
    <label>关键形或变形器<select data-target></select></label>
    <label>形状轴<select data-axis></select></label>
    <label><input type="checkbox" data-repeat>在本轴键值范围内重复</label>
    <label><input type="checkbox" data-arc>单轴位移沿圆弧</label>
    <div class="commands"><label>圆心 X<input data-x type="number" step="any"></label>
    <label>圆心 Y<input data-y type="number" step="any"></label></div>
    <small>圆心使用与位移键相同的局部坐标。首尾接合会将首端各关键形复制到末端，覆盖原末端键。</small>
    <div class="commands"><button data-preview>预览</button><button data-restore>还原</button>
    <button data-save>应用插值</button><button data-close>复制首端到末端</button></div>`;
  host.append(box);
  const el=k=>box.querySelector('[data-'+k+']'),run=f=>async()=>{try{await f();}catch(e){notify(e.message);}};
  const list=()=>['form','deformer'].flatMap(kind=>(model().rig[kind+'s']??[]).filter(f=>f.axes?.length)
    .map(f=>({kind,f,id:kind+' · '+f.id})));
  const current=()=>list().find(o=>o.id===el('target').value);
  function fill(k,rows){
    const n=el(k),old=n.value;n.replaceChildren(...rows.map(([id,name])=>new Option(name,id)));
    if(rows.some(([id])=>String(id)===old))n.value=old;
  }
  function axis(){
    const a=current()?.f.axes[el('axis').value];
    el('repeat').checked=!!a?.repeat;
  }
  function target(){
    const f=current()?.f;
    fill('axis',f?.axes.map((a,i)=>[i,a.parameter])??[]);
    el('arc').checked=!!f?.arc;el('arc').disabled=f?.axes.length!==1;
    el('x').value=f?.arc?.[0]??0;el('y').value=f?.arc?.[1]??0;axis();
  }
  function input(){el('cycle').checked=!!model().rig.parameters[el('input').value]?.repeat;}
  function refresh(){
    fill('input',Object.keys(model().rig.parameters).map(id=>[id,id]));
    fill('target',list().map(o=>[o.id,o.id]));
    target();input();
  }
  function command(close=false){
    const item=current();if(!item)throw Error('请先制作关键形或变形器');
    const form=structuredClone(item.f),i=Number(el('axis').value);
    if(el('repeat').checked)form.axes[i].repeat=true;else delete form.axes[i].repeat;
    if(el('arc').checked)form.arc=[el('x').valueAsNumber,el('y').valueAsNumber];else delete form.arc;
    return {op:item.kind+'.set',value:close?closeSeam(form,i):form};
  }
  el('input').onchange=input;el('target').onchange=target;el('axis').onchange=axis;
  el('param').onclick=run(()=>{
    const id=el('input').value;
    return dispatch({op:'param.set',id,value:{...model().rig.parameters[id],repeat:el('cycle').checked}});
  });
  el('preview').onclick=run(()=>preview(command()));el('restore').onclick=run(restore);
  el('save').onclick=run(()=>dispatch(command()));el('close').onclick=run(()=>dispatch(command(true)));
  refresh();return refresh;
}
