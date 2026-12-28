import {channelNames,defaultRange} from './modeling-control.mjs';

const outputs=['angle','scaleX','scaleY','shear','x','y'];
const newRow=(to,source)=>({
  from:source?.from??'x',input:source?.input.slice()??[0,100],to,
  output:to==='angle'?[0,180]:to.startsWith('scale')?[1,1.5]:defaultRange(to),mix:1
});

export function mappingRows(box,onChange){
  box.innerHTML=`
    <label>映射行<select name="row"></select></label>
    <div class="coord"><label>源通道<select name="from"></select></label><label>输出通道<select name="to"></select></label></div>
    <div class="coord"><label>输入起点<input name="a" type="number" step="any"></label>
      <label>输入终点<input name="b" type="number" step="any"></label></div>
    <div class="coord"><label>输出起点<input name="lo" type="number" step="any"></label>
      <label>输出终点<input name="hi" type="number" step="any"></label></div>
    <label>本行权重<input name="strength" type="number" min="0" max="1" step=".01"></label>
    <button data-add>添加映射行</button><button data-drop>删除本行</button>`;
  const get=k=>box.querySelector('[name="'+k+'"]');
  const add=box.querySelector('[data-add]'),drop=box.querySelector('[data-drop]');
  const fields=['row','from','to','a','b','lo','hi','strength'];
  const f=Object.fromEntries(fields.map(k=>[k,get(k)]));
  const options=()=>outputs.map(k=>new Option(channelNames[k],k));
  f.from.replaceChildren(...options());f.to.replaceChildren(...options());
  let rows,index;
  const current=()=>rows?.[index];
  const title=m=>channelNames[m.from]+' → '+channelNames[m.to];
  function select(i){
    index=i;
    const r=current();
    f.row.replaceChildren(...rows.map((m,n)=>new Option((n+1)+' · '+title(m),n)));
    f.row.value=i;f.from.value=r.from;f.to.value=r.to;
    for(const o of f.to.options)o.disabled=o.value!==r.to&&rows.some(m=>m.to===o.value);
    [f.a.value,f.b.value]=r.input;[f.lo.value,f.hi.value]=r.output;f.strength.value=r.mix??1;
    drop.disabled=rows.length===1;add.disabled=rows.length===outputs.length;
    onChange(r,true);
  }
  add.onclick=()=>{
    const to=outputs.find(k=>!rows.some(m=>m.to===k));
    rows.push(newRow(to,current()));select(rows.length-1);
  };
  drop.onclick=()=>{rows.splice(index,1);select(Math.max(0,index-1));};
  f.row.onchange=()=>select(+f.row.value);
  f.from.onchange=()=>{current().from=f.from.value;current().input=defaultRange(f.from.value);select(index);};
  f.to.onchange=()=>{Object.assign(current(),newRow(f.to.value,current()));select(index);};
  for(const el of [f.a,f.b,f.lo,f.hi,f.strength])el.oninput=()=>{
    const r=current();
    r.input=[f.a.valueAsNumber,f.b.valueAsNumber];r.output=[f.lo.valueAsNumber,f.hi.valueAsNumber];
    r.mix=f.strength.valueAsNumber;onChange(r,false);
  };
  return {current,read:()=>structuredClone(rows),load(list,preferred){
    rows=structuredClone(list??[newRow('angle')]);
    select(Math.max(0,rows.findIndex(r=>r.to===preferred)));
  }};
}
