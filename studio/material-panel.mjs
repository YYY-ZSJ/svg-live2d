export function mountMaterialPanel({host,model,selected,dispatch,notify}) {
  host.innerHTML='<details><summary>材质颜色关键帧</summary><label>来源<select data-mat="owner"><option value="parameter">参数</option><option value="master">主时间轴</option><option value="clip">片段</option></select></label>'+
    '<label>片段<select data-mat="clip"></select></label><label>已有颜色轨道<select data-mat="track"></select></label>'+
    '<label>轨道 ID<input data-mat="id"></label><label>绘图对象 ID<input data-mat="target"></label><button data-mat="selection">使用选中对象</button>'+
    '<label>驱动参数<select data-mat="parameter"></select></label><label>已有键<select data-mat="key"></select></label>'+
    '<label>键位置（参数值或秒）<input data-mat="at" type="number" step="any" value="0"></label>'+
    '<label>RGB 乘数（0 到 4）<input data-mat="multiply" value="1, 1, 1"></label><label>RGB 加色（−1 到 1）<input data-mat="add" value="0, 0, 0"></label>'+
    '<label>alpha 乘数<input data-mat="alpha" type="number" min="0" max="1" step="any" value="1"></label>'+
    '<label>到下一键的插值<select data-mat="curve"><option value="linear">线性</option><option value="smooth">缓动</option><option value="step">保持</option><option value="inverseStep">立即跳至下一值</option><option value="bezier">贝塞尔</option></select></label>'+
    '<label>贝塞尔 x₁, y₁, x₂, y₂<input data-mat="bezier" value="0.42, 0, 0.58, 1"></label>'+
    '<button data-mat="save">写入颜色键</button> <button data-mat="delete">删除此键</button> <button data-mat="remove">移除轨道</button></details>';
  const el=k=>host.querySelector('[data-mat="'+k+'"]'),text=k=>el(k).value.trim(),pane=host.firstElementChild;
  const list=(select,kvs)=>{const old=select.value;select.replaceChildren(...kvs.map(([id,label])=>new Option(label,id)));if(kvs.some(([id])=>id===old))select.value=old;};
  const owner=()=>text('owner')==='parameter'?model().rig:text('owner')==='master'?model().animation:model().animation.clips?.find(c=>c.id===text('clip'));
  const record=()=>owner()?.materials?.find(r=>r.id===text('track'));
  const rgb=(k,size)=>{const values=text(k).split(',').map(s=>s.trim()?Number(s):NaN);if(values.length!==size||!values.every(Number.isFinite))throw Error('请用逗号输入 '+size+' 个数值');return values;};
  const curve=()=>{el('bezier').parentElement.hidden=text('curve')!=='bezier';};
  function key(){
    const item=record()?.keys.find(k=>String(k.at)===text('key'));
    el('at').value=item?.at??0;el('multiply').value=(item?.multiply??[1,1,1]).join(', ');el('add').value=(item?.add??[0,0,0]).join(', ');el('alpha').value=item?.alpha??1;
    el('curve').value=Array.isArray(item?.curve)?'bezier':item?.curve??'linear';if(Array.isArray(item?.curve))el('bezier').value=item.curve.join(', ');curve();
  }
  function track(){
    const r=record();el('id').value=r?.id??'';el('target').value=r?.target??selected()??'';
    if(r?.parameter)el('parameter').value=r.parameter;
    list(el('key'),[['','新键'],...(r?.keys??[]).map(k=>[String(k.at),String(k.at)])]);key();
  }
  function tracks(){
    el('clip').parentElement.hidden=text('owner')!=='clip';el('parameter').parentElement.hidden=text('owner')!=='parameter';
    list(el('track'),[['','新轨道'],...(owner()?.materials??[]).map(r=>[r.id,r.id+' · '+r.target])]);track();
  }
  function refresh(){
    if(!pane.open)return;
    list(el('clip'),(model().animation.clips??[]).map(c=>[c.id,c.label??c.id]));
    list(el('parameter'),Object.entries(model().rig.parameters).map(([id,p])=>[id,p.label??id]));tracks();
  }
  const target=()=>({owner:text('owner'),clip:text('owner')==='clip'?text('clip'):undefined,id:text('id')});
  const action=(id,fn)=>el(id).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};
  el('selection').onclick=()=>el('target').value=selected()??'';
  action('save',async()=>{
    const cmd=target(),at=el('at').valueAsNumber,value={multiply:rgb('multiply',3),add:rgb('add',3),alpha:el('alpha').valueAsNumber,curve:text('curve')==='bezier'?rgb('bezier',4):text('curve')};
    const old=owner()?.materials?.find(r=>r.id===cmd.id),keys=[...(old?.keys??[]).filter(k=>k.at!==at),{at,...value}].sort((a,b)=>a.at-b.at);
    const valueRecord={target:text('target'),keys};
    if(cmd.owner==='parameter')valueRecord.parameter=text('parameter');
    await dispatch({op:'material-set',...cmd,value:valueRecord});
    refresh();el('track').value=cmd.id;track();el('key').value=String(at);key();
  });
  action('delete',()=>dispatch({op:'material-key',...target(),at:el('at').valueAsNumber,value:null}));
  action('remove',()=>dispatch({op:'material-remove',...target()}));
  pane.ontoggle=refresh;el('owner').onchange=el('clip').onchange=tracks;el('track').onchange=track;el('key').onchange=key;el('curve').onchange=curve;
  return refresh;
}
