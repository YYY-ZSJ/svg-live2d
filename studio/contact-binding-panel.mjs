export function mountContactBindingPanel({host,model,selected,dispatch,preview,restore,notify}){
  host.innerHTML=`<details><summary>修正部件的接触绑定</summary>
    <label>已确认部件<select data-cb="part"></select></label><label>绘图<select data-cb="target"></select></label>
    <button data-cb="pick">使用画布所选对象</button><output data-cb="prior"></output>
    <label>运动关系<select data-cb="mode"><option value="fixed">解除错误骨或曲线</option><option value="rigid">随指定骨</option><option value="anchors">多锚衣料</option></select></label>
    <label data-cb="boneLabel">参考骨<select data-cb="bone"></select></label>
    <div data-cb="material"><label>材料网格（已有网格可留空）<textarea data-cb="mesh" rows="2"></textarea></label>
    <label>网格顶点<input data-cb="vertex" type="number" min="0" step="1" value="0"></label><button data-cb="pin">将此顶点钉到参考骨</button>
    <label>接触锚与各骨份额<textarea data-cb="pins" rows="3">[]</textarea></label></div>
    <label>判断依据<input data-cb="note"></label><button data-cb="preview">预览接触绑定</button> <button data-cb="cancel">退出预览</button> <button data-cb="apply">应用接触绑定</button></details>`;
  const el=k=>host.querySelector(`[data-cb="${k}"]`),value=k=>el(k).value;
  function options(k,ids){
    const node=el(k),old=node.value;node.replaceChildren(...ids.map(v=>new Option(v,v)));if(ids.includes(old))node.value=old;
  }
  let replace={skin:null,curve:null};
  function target(){
    const m=model(),id=value('target');
    replace={skin:m.rig.skins?.find(s=>s.target===id)?.id??null,curve:m.rig.curves?.find(c=>c.target===id)?.id??null};
    el('prior').textContent='当前蒙皮 '+(replace.skin??'无')+' · 曲线 '+(replace.curve??'无');
    for(const k of ['preview','apply'])el(k).disabled=!id;
  }
  function parts(){
    const part=model().structure?.parts.find(p=>p.id===value('part'));options('target',part?.targets??[]);target();
  }
  function showMode(){el('material').hidden=value('mode')!=='anchors';el('boneLabel').hidden=value('mode')==='fixed';}
  function refresh(){
    options('part',(model().structure?.parts??[]).filter(p=>p.status==='confirmed').map(p=>p.id));
    options('bone',(model().rig.bones??[]).map(b=>b.id));parts();showMode();
  }
  function command(){
    const mode=value('mode'),binding={mode};
    if(mode==='rigid')binding.bone=value('bone');
    if(mode==='anchors'){binding.anchors=JSON.parse(value('pins'));if(value('mesh').trim())binding.mesh=JSON.parse(value('mesh'));}
    return {op:'structure.bindContact',id:value('part'),target:value('target'),replace:{...replace},binding,note:value('note')};
  }
  function action(k,fn){el(k).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};}
  action('pick',()=>{const id=selected(),part=model().structure?.parts.find(p=>p.status==='confirmed'&&p.targets.includes(id));
    if(!part)throw Error('画布所选对象尚无确认部件');el('part').value=part.id;parts();el('target').value=id;target();});
  action('pin',()=>{const vertex=el('vertex').valueAsNumber,bone=value('bone');
    if(!Number.isInteger(vertex)||vertex<0||!bone)throw Error('请选择网格顶点和参考骨');
    const pins=JSON.parse(value('pins'));el('pins').value=JSON.stringify([...pins.filter(p=>p.vertex!==vertex),{vertex,weights:{[bone]:1}}],null,2);});
  action('preview',()=>preview(command()));action('cancel',restore);action('apply',()=>dispatch(command()));
  el('part').onchange=parts;el('target').onchange=target;el('mode').onchange=showMode;
  refresh();return refresh;
}
