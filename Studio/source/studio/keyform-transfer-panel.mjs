export function mountTransferPanel({host,model,preview,dispatch,restore,notify}){
  const el=document.createElement('details');el.innerHTML='<summary>复制、镜像与局部修形</summary><label>源关键形<select data-source></select></label><label>源格点<select data-from></select></label><label>目标关键形<select data-id></select></label><fieldset data-at><legend>目标参数格点</legend></fieldset><label>传递方式<select data-mode><option value="">局部坐标复制</option><option value="x">沿原图竖线镜像</option><option value="y">沿原图横线镜像</option></select></label><label>镜像轴坐标<input data-origin type="number" step="any" value="0"></label><label>混合权重<input data-weight type="number" min="0" max="1" step=".05" value="1"></label><label>目标顶点编号（留空为全部）<input data-vertices></label><label>目标到源的顶点对应（可选）<input data-map></label><label><input type="checkbox" data-material>按材料面插值跨拓扑</label><label>允许外投距离<input data-distance type="number" step="any" min="0" value="0"></label><button data-preview>预览关键形</button><button data-apply>写入目标格点</button><button data-restore>退出关键形预览</button>';
  host.append(el);const field=k=>el.querySelector('[data-'+k+']'),forms=()=>model().rig.forms??[];
  function options(select,rows,initial){
    const old=select.value;select.replaceChildren(...rows.map(([label,val])=>new Option(label,val)));
    if(rows.some(([,v])=>v===old))select.value=old;else if(initial!=null)select.value=initial;
  }
  function fromKeys(){
    const form=forms().find(f=>f.id===field('source').value);
    options(field('from'),(form?.keys??[]).map(k=>[k.at.join(', '),JSON.stringify(k.at)]));
  }
  function axes(){
    const form=forms().find(f=>f.id===field('id').value),area=field('at');
    const old=new Map([...area.querySelectorAll('select')].map(s=>[s.dataset.parameter,s.value]));
    area.querySelectorAll('label').forEach(l=>l.remove());
    for(const a of form?.axes??[]){
      const label=document.createElement('label'),input=document.createElement('select');input.dataset.parameter=a.parameter;
      label.append(a.parameter,input);area.append(label);options(input,a.keys.map(k=>[String(k),String(k)]));
      if(a.keys.map(String).includes(old.get(a.parameter)))input.value=old.get(a.parameter);
    }
  }
  function refresh(){
    const rows=forms().map(f=>[f.id+' · '+f.target,f.id]);for(const k of ['source','id'])options(field(k),rows);
    fromKeys();axes();for(const k of ['apply','preview'])field(k).disabled=!rows.length||!field('from').value;
  }
  function command(){
    const numbers=key=>field(key).value.trim().split(/[，,\s]+/).map(Number),axis=field('mode').value;
    return {op:'form.transfer',id:field('id').value,source:field('source').value,from:JSON.parse(field('from').value),
      at:[...field('at').querySelectorAll('select')].map(s=>Number(s.value)),weight:Number(field('weight').value),
      ...(axis?{mirror:{axis,origin:Number(field('origin').value)}}:{}),...(field('vertices').value.trim()?{vertices:numbers('vertices')}:{}),
      ...(field('material').checked?{material:true,maxDistance:field('distance').valueAsNumber}:{}),
      ...(field('map').value.trim()?{vertexMap:numbers('map')}:{})};
  }
  field('source').onchange=refresh;field('id').onchange=axes;
  for(const [k,fn] of [['apply',dispatch],['preview',preview]])field(k).onclick=async()=>{try{await fn(command());}catch(e){notify(e.message);}};
  field('restore').onclick=restore;refresh();return refresh;
}
