import {importDrawing} from './svg-dom.mjs';

function originalFillRules(model,ids){
  const host=document.createElement('div');host.style.cssText='position:fixed;left:-10000px;top:0;width:32px;height:32px;visibility:hidden';
  document.body.append(host);
  try{
    const svg=importDrawing(host.attachShadow({mode:'open'}),model.source.svg,model.view,model.resources);
    return Object.fromEntries(ids.map(id=>[id,getComputedStyle(svg.getElementById(id)).fillRule]));
  }finally{host.remove();}
}
export function mountBooleanPanel({host,model,index,getSelection,setSelection,dispatch,notify,preview,restore}){
  const panel=document.createElement('details');host.append(panel);
  panel.innerHTML='<summary>路径布尔运算</summary><label>主体路径<select data-subject></select></label><label>区域运算<select data-op><option value="union">并集</option><option value="intersection">交集</option><option value="difference">从主体减去其余路径</option></select></label><label>曲线容差（根坐标）<input type="number" min="0" step="any" data-tol placeholder="按画幅自动"></label><small>结果沿用主体的 ID、图层和外观。其他输入的源路径保存在工程来源记录中。</small><button data-preview>预览轮廓运算</button><button data-back>退出轮廓预览</button><button data-apply>应用轮廓运算</button><output data-result></output>';
  const q=k=>panel.querySelector('[data-'+k+']');
  function command(){
    const ids=getSelection(),primary=q('subject').value;
    if(ids.length<2||!ids.includes(primary)||ids.some(id=>index().get(id)?.[0]!=='path'))throw Error('先多选至少两条闭合源路径');
    return {op:'path.boolean',ids:[primary,...ids.filter(id=>id!==primary)],operation:q('op').value,
      fillRules:originalFillRules(model(),ids),...(q('tol').value?{tolerance:q('tol').valueAsNumber}:{})};
  }
  const act=(k,callback)=>q(k).onclick=async()=>{try{await callback();}catch(e){notify(e.message);}};
  act('preview',()=>preview(command()));act('back',restore);
  act('apply',async()=>{
    const cmd=command();await dispatch(cmd);await setSelection([cmd.ids[0]]);
    const result=model().provenance.pathBooleans.at(-1);
    q('result').textContent=result.outputRings?result.outputRings+' 个轮廓，'+result.outputVertices+' 个可编辑顶点':'结果为空，主体保留为空路径';
  });
  let previous='';
  return ()=>{
    const ids=getSelection(),key=JSON.stringify(ids);if(key===previous)return;
    previous=key;const last=q('subject').value;
    q('subject').replaceChildren(...ids.map(id=>new Option(id,id)));
    if(ids.includes(last))q('subject').value=last;
    q('preview').disabled=q('apply').disabled=ids.length<2||ids.some(id=>index().get(id)?.[0]!=='path');
  };
}
