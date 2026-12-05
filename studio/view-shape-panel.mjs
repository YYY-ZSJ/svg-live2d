export function mountViewShapePanel({host,model,dispatch,notify,preview,restore}){
  const panel=document.createElement('details');host.append(panel);
  panel.innerHTML='<summary>关键视角风格修正</summary><label>已有修形<select data-list></select></label><label>修形 ID<input data-id></label><label>绘图表面<select data-surface></select></label><label>横轴<select data-x></select></label><label>横轴格点<select data-kx></select></label><label>纵轴<select data-y></select></label><label>纵轴格点<select data-ky></select></label><label>旋转中心 x, y<input data-pivot></label><label>平移 x, y<input data-move value="0, 0"></label><label>缩放 x, y<input data-scale value="1, 1"></label><label>修正旋转（度）<input data-angle type="number" value="0" step="any"></label><button data-preview>预览此视角</button><button data-return>结束预览</button><button data-write>写入视角格点</button><button data-clear>清除此格点</button><button data-remove>移除整组修形</button>';
  const f=k=>panel.querySelector('[data-'+k+']'),rig=()=>model().rig;
  const opts=(k,list)=>{const prev=f(k).value;f(k).replaceChildren(...list.map(v=>new Option(String(v),String(v))));if(list.some(v=>String(v)===prev))f(k).value=prev;};
  const known=()=>rig().viewShapes?.find(a=>a.id===f('id').value);
  function grid(k){
    const axis=f(k).value,p=rig().parameters[axis],existing=known()?.axes.find(a=>a.parameter===axis)?.keys;
    opts('k'+k,existing??(p?[...new Set([p.min,p.default??Math.max(p.min,Math.min(p.max,0)),p.max])]:[]));
  }
  function values(){
    const pos=at(),shape=known(),v=shape?.keys.find(k=>k.at.every((n,i)=>n===pos[i]))?.value??{};
    f('move').value=(v.move??[0,0]).join(', ');f('scale').value=(v.scale??[1,1]).join(', ');f('angle').value=v.angle??0;
    f('pivot').value=(shape?.pivot??rig().surfaces.find(s=>s.id===f('surface').value)?.center??[0,0]).join(', ');
  }
  const at=()=>[Number(f('kx').value),Number(f('ky').value)];
  function refresh(){
    opts('list',(rig().viewShapes??[]).map(v=>v.id));opts('surface',rig().surfaces.map(s=>s.id));
    const param=Object.keys(rig().parameters);opts('x',param);opts('y',param);
    if(f('y').value===f('x').value&&param.length>1)f('y').value=param.find(id=>id!==f('x').value);
    grid('x');grid('y');values();
  }
  f('list').onchange=()=>{const s=rig().viewShapes.find(s=>s.id===f('list').value);if(!s)return;
    if(s.axes.length!==2){notify('此修形请通过通用绑定命令编辑其参数维数');return;}
    f('id').value=s.id;f('surface').value=s.surface;f('x').value=s.axes[0].parameter;f('y').value=s.axes[1].parameter;grid('x');grid('y');values();
  };
  for(const k of ['x','y']){f(k).onchange=()=>{grid(k);values();};f('k'+k).onchange=values;}
  f('surface').onchange=values;
  function cmd(remove=false){
    const pair=k=>f(k).value.trim().split(/[\s,，]+/).map(Number);
    return {op:'view.key',id:f('id').value.trim(),surface:f('surface').value,axes:[f('x').value,f('y').value],at:at(),pivot:pair('pivot'),
      value:remove?null:{move:pair('move'),scale:pair('scale'),angle:f('angle').valueAsNumber}};
  }
  function action(k,fn){f(k).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};}
  action('write',()=>dispatch(cmd()));action('clear',()=>dispatch(cmd(true)));
  action('remove',()=>dispatch({op:'binding.remove',kind:'viewShape',id:f('id').value.trim()}));
  action('preview',()=>{const c=cmd();return preview({op:'batch',commands:[c,{op:'pose',values:Object.fromEntries(c.axes.map((a,i)=>[a,c.at[i]]))}]});});
  action('return',restore);refresh();return refresh;
}
