export function choose(accept){
  return new Promise(resolve=>{
    const input=document.createElement('input');input.type='file';input.accept=accept;
    input.onchange=()=>resolve(input.files[0]);input.oncancel=()=>resolve(null);input.click();
  });
}
export function dataURL(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(file);
  });
}
export function element(tag,text){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  return node;
}
export function fields(host,run){
  const controls=new Map();
  function row(...items){
    const box=element('div');box.className='row';box.append(...items);host.append(box);
  }
  function button(title,id,action,style=''){
    const node=element('button',title);node.id=id;node.className=style;
    node.onclick=run(action);return node;
  }
  function field(label,id,value,type=typeof value==='number'?'number':'text'){
    const wrap=element('label',label);
    const input=element(Array.isArray(type)?'select':type==='textarea'?'textarea':'input');
    input.id=id;controls.set(id,input);
    if(Array.isArray(type)){
      for(const [k,text] of type)input.append(new Option(text,String(k)));
    }else if(type!=='textarea')input.type=type;
    if(type==='checkbox'){
      wrap.className='check';input.checked=value;wrap.prepend(input);
    }else{
      if(type==='number')input.step='any';
      input.value=value;wrap.append(input);
    }
    return wrap;
  }
  function read(...names){
    return Object.fromEntries(names.map(key=>{
      const n=controls.get(key);
      if(n.type==='number'&&!Number.isFinite(n.valueAsNumber))throw Error('请填写数值 '+n.parentNode.textContent);
      return [key,n.type==='checkbox'?n.checked:n.type==='number'?n.valueAsNumber:n.value];
    }));
  }
  function options(id,label,rows,current,onChange){
    host.append(field(label,id,current,rows));
    const n=controls.get(id);n.onchange=run(()=>onChange(n.value));
  }
  function timing(v){
    row(field('入点 · 帧','start',v.start),field('出点 · 帧','end',v.end));
    row(field('源偏移 · 秒','offset',v.offset),field('速度','rate',v.rate));
    row(field('音量倍数','volume',v.volume),field('循环','loop',v.loop,'checkbox'));
  }
  return {field,button,row,read,options,timing,values:()=>read('start','end','offset','rate','volume','loop'),
    text:s=>host.append(element('p',s)),title:s=>host.append(element('h2',s))};
}
