export function mountCrossingPanel({host,model,index,getSelection,dispatch,notify,preview,restore}){
  const box=document.createElement('details');
  box.innerHTML='<summary>局部交叉绘序</summary><label>已有规则<select data-list></select></label><label>规则 ID<input data-id></label><label>原稿父组<input data-parent></label><label>原稿下层<input data-lower></label><label>原稿上层<input data-upper></label><button data-select>使用选中的两片</button><label>父局部区域 x, y, 宽, 高<input data-region></label><label>参数<select data-param></select></label><label>生效下限<input type="number" step="any" data-min></label><label>生效上限<input type="number" step="any" data-max></label><button data-preview>预览交换</button><button data-apply>保存交叉规则</button><button data-reset>结束预览</button><button data-remove>删除交叉规则</button>';
  host.append(box);const f=k=>box.querySelector('[data-'+k+']');
  const pairs=()=>model().rig.crossings??[];
  function refresh(){
    for(const [key,entries] of [['list',pairs().map(r=>r.id)],['param',Object.keys(model().rig.parameters)]]){
      const old=f(key).value;f(key).replaceChildren(...entries.map(k=>new Option(k,k)));
      if(entries.includes(old))f(key).value=old;
    }
    f('remove').disabled=!pairs().length;
  }
  f('list').onchange=()=>{const r=pairs().find(r=>r.id===f('list').value);if(!r)return;
    for(const k of ['id','parent','lower','upper'])f(k).value=r[k];
    f('region').value=r.region.join(', ');f('param').value=r.parameter;f('min').value=r.range[0];f('max').value=r.range[1];
  };
  f('param').onchange=()=>{const r=model().rig.parameters[f('param').value];if(r){f('min').value=r.min;f('max').value=r.max;}};
  function bind(name,fn){f(name).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};}
  bind('select',()=>{
    const ids=getSelection();if(ids.length!==2)throw Error('请在图层树多选两个同级片段');
    for(const [id,node] of index()){
      const children=node.slice(2).filter(n=>Array.isArray(n)&&ids.includes(n[1].id));
      if(children.length===2){f('parent').value=id;f('lower').value=children[0][1].id;f('upper').value=children[1][1].id;return;}
    }
    throw Error('两个绘制片段需要同一原稿父组');
  });
  const cmd=()=>({op:'binding.set',kind:'crossing',value:{id:f('id').value.trim(),parent:f('parent').value.trim(),
    lower:f('lower').value.trim(),upper:f('upper').value.trim(),region:f('region').value.trim().split(/[，,\s]+/).map(Number),
    parameter:f('param').value,range:[f('min').valueAsNumber,f('max').valueAsNumber]}});
  bind('preview',()=>preview(cmd()));bind('apply',async()=>{await dispatch(cmd());refresh();f('list').value=f('id').value;});
  bind('remove',()=>dispatch({op:'binding.remove',kind:'crossing',id:f('list').value}));bind('reset',restore);
  refresh();f('param').onchange();return refresh;
}
