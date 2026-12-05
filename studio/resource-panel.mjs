import {resourceInfo} from './resource-commands.mjs';

function readBytes(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(',')+1));
    reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file);
  });
}

export function mountResourcePanel({host,model,index,selected,dispatch,notify}) {
  host.innerHTML='<details><summary>工程资源</summary><label>已有资源<select data-r="list"></select></label><label>原 SVG 中的资源 URI<input data-r="uri"></label><label>本地文件<input type="file" data-r="file"></label><label>MIME 类型<input data-r="mime"></label><button data-r="write">导入或替换资源</button> <button data-r="remove">移除资源</button><p><output data-r="info" style="overflow-wrap:anywhere"></output></p><label>图像对象<select data-r="target"></select></label><button data-r="attach">引用当前资源</button> <button data-r="detach">解除对象引用</button></details>';
  const el=k=>host.querySelector(`[data-r="${k}"]`), pane=host.firstElementChild;
  function show() {
    const uri=el('list').value,info=el('info');el('uri').value=uri;
    if(!uri){info.textContent='';el('mime').value=el('file').files[0]?.type??'';return;}
    const r=resourceInfo(model(),uri);el('mime').value=r.mime;
    info.textContent=`${r.bytes} 字节 · SHA-256 ${r.sha256}`+(r.references.length?' · 引用 '+r.references.join('、'):' · 暂无引用');
  }
  function refresh() {
    if(!pane.open)return;
    const choice=el('list').value,target=el('target').value,table=model().resources??{};
    el('list').replaceChildren(new Option('新建资源',''),...Object.keys(table).map(uri=>new Option(uri,uri)));
    el('list').value=Object.hasOwn(table,choice)?choice:'';
    const images=[...index()].filter(([,n])=>['image','feImage'].includes(n[0].split(':').at(-1))).map(([id])=>id);
    el('target').replaceChildren(...images.map(id=>new Option(id,id)));
    if(images.includes(selected()))el('target').value=selected();else if(images.includes(target))el('target').value=target;
    show();
  }
  pane.ontoggle=refresh;el('list').onchange=show;
  el('file').onchange=()=>{
    const file=el('file').files[0];if(!file)return;
    if(!el('uri').value)el('uri').value='assets/'+file.name;
    if(file.type)el('mime').value=file.type;
    else if(!el('mime').value)el('mime').value='application/octet-stream';
  };
  function action(id,fn){el(id).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};}
  action('write',async()=>{
    const uri=el('uri').value.trim(),file=el('file').files[0];if(!file)throw Error('请先选择本地文件');
    await dispatch({op:'resource-set',uri,mime:el('mime').value.trim(),data:await readBytes(file)});
    refresh();el('list').value=uri;el('file').value='';show();
  });
  action('remove',async()=>{await dispatch({op:'resource-remove',uri:el('list').value});refresh();});
  for(const [btn,detach] of [['attach',false],['detach',true]])action(btn,async()=>{
    const id=el('target').value;if(!id)throw Error('工程中需要一个具有稳定 ID 的图像对象');
    await dispatch({op:'resource-attach',id,uri:detach?null:el('list').value});refresh();
  });
  return refresh;
}
