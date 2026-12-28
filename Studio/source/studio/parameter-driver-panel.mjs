export function mountDriverPanel({host,model,dispatch,preview,notify}){
  const section=document.createElement('details');
  section.innerHTML='<summary>参数驱动曲线</summary><label>目标参数<select data-target></select></label><label>输入参数<select data-source></select></label><div data-keys></div><button data-add>插入映射键</button><button data-preview>预览驱动</button><button data-save>保存驱动</button><button data-remove>解除驱动</button>';
  host.append(section);
  const field=name=>section.querySelector('[data-'+name+']');
  const target=field('target'),source=field('source'),keys=field('keys');
  function row(x,y,curve='linear'){
    const line=document.createElement('div');line.className='driver-key';
    const number=(label,v)=>{const n=document.createElement('input');n.type='number';n.step='any';n.value=v;n.setAttribute('aria-label',label);return n;};
    const a=number('输入值',x),b=number('输出值',y),ease=document.createElement('select');
    for(const [val,label] of [['linear','线性'],['smooth','缓动'],['step','阶跃'],['bezier','贝塞尔']])ease.add(new Option(label,val));
    ease.setAttribute('aria-label','映射插值');ease.value=Array.isArray(curve)?'bezier':curve;
    const handles=document.createElement('input');handles.value=Array.isArray(curve)?curve.join(','):'0.25,0.1,0.25,1';
    handles.setAttribute('aria-label','贝塞尔控制坐标');handles.hidden=ease.value!=='bezier';
    ease.onchange=()=>{handles.hidden=ease.value!=='bezier';};
    const remove=document.createElement('button');remove.textContent='删键';remove.onclick=()=>line.remove();
    line.append(a,b,ease,remove,handles);
    line.readKey=()=>[a.valueAsNumber,b.valueAsNumber,ease.value==='bezier'?handles.value.split(',').map(v=>v.trim()===''?NaN:Number(v)):ease.value];
    keys.append(line);
  }
  function populate(select,ids,current){
    select.replaceChildren(...ids.map(id=>new Option(id,id)));
    if(ids.includes(current))select.value=current;
  }
  function defaults(){
    const params=model().rig.parameters,a=params[source.value],b=params[target.value];
    keys.replaceChildren();if(a&&b){row(a.min,b.min);row(a.max,b.max);}
  }
  function pick(){
    const r=model().rig,record=r.parameterDrivers?.find(d=>d.target===target.value);
    populate(source,Object.keys(r.parameters).filter(id=>id!==target.value),record?.source??source.value);
    const enabled=Boolean(target.value&&source.value);
    for(const name of ['preview','save','add'])field(name).disabled=!enabled;
    field('remove').disabled=!record;
    if(!record){defaults();return;}
    keys.replaceChildren();for(const key of record.keys)row(...key);
  }
  function refresh(){
    populate(target,Object.keys(model().rig.parameters),target.value);pick();
  }
  const command=()=>({op:'driver.set',target:target.value,source:source.value,keys:[...keys.children].map(e=>e.readKey()).sort((a,b)=>a[0]-b[0])});
  const run=fn=>async()=>{try{await fn();}catch(e){notify(e.message);}};
  target.onchange=pick;source.onchange=defaults;
  field('add').onclick=()=>{
    const k=command().keys;if(k.length<2){defaults();return;}
    let gap=0;for(let i=1;i<k.length-1;i++)if(k[i+1][0]-k[i][0]>k[gap+1][0]-k[gap][0])gap=i;
    row((k[gap][0]+k[gap+1][0])/2,(k[gap][1]+k[gap+1][1])/2);
  };
  field('preview').onclick=run(()=>preview(command()));
  field('save').onclick=run(()=>dispatch(command()));
  field('remove').onclick=run(()=>dispatch({op:'driver.remove',target:target.value}));
  refresh();return refresh;
}
