import {propertiesAt} from './property-tracks.mjs';
import {tintKeys,neutralTint} from './slot-tint.mjs';

const rgb=['R','G','B'];
const toHex=(v,prefix)=>'#'+rgb.map(c=>Math.round(v[prefix+c]*255).toString(16).padStart(2,'0')).join('');

export function slotTintPanel(host,{model,exportPose,dispatch,notify}){
  const panel=document.createElement('details');
  panel.innerHTML=`<summary>插槽双色与透明度</summary>
    <label>亮部颜色<input type="color" data-light></label><label>暗部颜色<input type="color" data-dark></label>
    <label>插槽透明度<input data-alpha type="number" min="0" max="1" step="0.01"></label>
    <button data-rest>写入默认色</button><button data-reset>恢复原画色</button>
    <label>颜色所在时间轴<select data-clip></select></label>
    <label>颜色时间（秒）<input data-time type="number" min="0" step="any" value="0"></label>
    <button data-clock>读取当前主轴姿态</button>
    <label>打键范围<select data-which><option value="">双色与透明度</option><option value="light">仅亮部</option>
    <option value="dark">仅暗部</option><option value="alpha">仅透明度</option></select></label>
    <button data-write>写入插槽颜色键</button>
    <small>颜色跟随换装和序列。具体分量和切线在「骨、附件与绘序属性帧」修改。</small>`;
  host.append(panel);
  const el=key=>panel.querySelector('[data-'+key+']');
  let item,coeff;
  function display(value){
    coeff={...neutralTint,...value};
    for(const prefix of ['light','dark'])el(prefix).value=toHex(coeff,prefix);
    el('alpha').value=coeff.alpha;
  }
  function values(){
    const value={...coeff,alpha:el('alpha').valueAsNumber};
    for(const name of ['light','dark']){
      const hex=el(name).value;
      if(hex===toHex(coeff,name))continue;
      rgb.forEach((c,i)=>{value[name+c]=parseInt(hex.slice(1+i*2,3+i*2),16)/255;});
    }
    return value;
  }
  const run=fn=>async()=>{try{await fn();}catch(e){notify(e.message);}};
  el('rest').onclick=run(()=>dispatch({op:'slot.set',value:{...item,tint:values()}}));
  el('reset').onclick=run(()=>{const value={...item};delete value.tint;return dispatch({op:'slot.set',value});});
  el('clock').onclick=run(()=>{
    const current=exportPose().time,root=model();
    const pose=propertiesAt(root,current).tints;
    el('clip').value='';el('time').value=current;display({...item.tint,...pose?.[item.id]});
  });
  el('write').onclick=run(()=>{
    const selected=Object.entries(values()).filter(([k])=>k.startsWith(el('which').value));
    return dispatch(tintKeys(model(),item.id,el('clip').value||undefined,el('time').valueAsNumber,Object.fromEntries(selected)));
  });
  return slot=>{
    item=slot;panel.hidden=!slot;if(!slot)return;
    const active=el('clip').value;
    el('clip').replaceChildren(new Option('主时间轴',''),...(model().animation.clips??[]).map(c=>new Option(c.label??c.id,c.id)));
    if([...el('clip').options].some(o=>o.value===active))el('clip').value=active;
    display(slot.tint);
  };
}
