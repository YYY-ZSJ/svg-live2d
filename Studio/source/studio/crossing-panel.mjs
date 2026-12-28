export function mountCrossingPanel({host,model,index,getSelection,dispatch,notify,preview,restore,observe,service}){
  const box=document.createElement('details');
  box.innerHTML='<summary>局部交叉绘序</summary><label>已有规则<select data-list></select></label><label>规则 ID<input data-id></label><label>静止遮挡依据<select data-evidence></select></label><label>原稿父组<input data-parent></label><label>原稿下层<input data-lower></label><label>原稿上层<input data-upper></label><button data-select>使用选中的两片</button><label>父局部裁剪轮廓<select data-stencil></select></label><label>父局部区域 x, y, 宽, 高<input data-region></label><label>参数<select data-param></select></label><label>生效下限<input type="number" step="any" data-min></label><label>生效上限<input type="number" step="any" data-max></label><button data-preview>预览交换</button><button data-apply>保存交叉规则</button><button data-reset>结束预览</button><button data-remove>删除交叉规则</button><fieldset><legend>固定尺寸的曲线边缘</legend><label>输出宽度<input data-w type="number" min="1" max="8192"></label><label>输出高度<input data-h type="number" min="1" max="8192"></label><button data-measure>采样原稿曲线</button><button data-open>导入采样</button><input data-file type="file" accept=".json" hidden><button data-clear>移除采样</button><output data-coverage></output></fieldset><output data-issue aria-live="polite"></output>';
  host.append(box);const f=k=>box.querySelector('[data-'+k+']');
  const pairs=()=>model().rig.crossings??[];
  function fillOptions(control,rows){
    const old=control.value;control.replaceChildren(...rows.map(([value,label])=>new Option(label,value)));
    if(rows.some(([value])=>value===old))control.value=old;
  }
  const proofKey=(basis,id)=>JSON.stringify([basis,id]);
  const proofs=()=>[model().structure?.nativeOrders,model().structure?.materialOrders,model().structure?.borderDepth]
    .filter(Boolean).flatMap(m=>m.candidates.filter(c=>c.status==='confirmed').map(c=>({key:proofKey(m.basis,c.id),basis:m.basis,c})));
  function writeParent(lower,upper){
    f('parent').value='';
    for(const [id,node] of index()){
      const children=node.slice(2).filter(Array.isArray);
      if(children.some(n=>n[1].id===lower)&&children.some(n=>n[1].id===upper)){f('parent').value=id;return;}
    }
  }
  function regionMode(){f('region').disabled=Boolean(f('stencil').value);}
  f('stencil').onchange=regionMode;
  f('evidence').onchange=()=>{
    const proof=proofs().find(r=>r.key===f('evidence').value);if(!proof)return;
    const c=proof.c;
    f('lower').value=(c.visibleNeighbors??[c.behind])[0]??'';f('upper').value=(c.frontSources??[c.front])[0]??'';
    writeParent(f('lower').value,f('upper').value);
  };
  function refresh(){
    fillOptions(f('evidence'),[['','手工指定'],...proofs().map(({key,c})=>[key,c.front+' → '+c.behind+' · '+c.id])]);
    fillOptions(f('stencil'),[['','使用父局部矩形'],...[...index()].filter(([,n])=>n[0]==='clipPath'&&(n[1].clipPathUnits??'userSpaceOnUse')==='userSpaceOnUse').map(([id])=>[id,id])]);
    regionMode();
    for(const [key,entries] of [['list',pairs().map(r=>r.id)],['param',Object.keys(model().rig.parameters)]]){
      const old=f(key).value;f(key).replaceChildren(...entries.map(k=>new Option(k,k)));
      if(entries.includes(old))f(key).value=old;
    }
    f('remove').disabled=!pairs().length;
  }
  f('list').onchange=()=>{const r=pairs().find(r=>r.id===f('list').value);if(!r)return;
    for(const k of ['id','parent','lower','upper'])f(k).value=r[k];
    f('evidence').value=r.evidence?proofKey(r.evidence.basis,r.evidence.candidate):'';
    f('stencil').value=r.stencil??'';f('region').value=r.region?.join(', ')??'';regionMode();f('param').value=r.parameter;f('min').value=r.range[0];f('max').value=r.range[1];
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
  function cmd(){
    const value={id:f('id').value.trim(),parent:f('parent').value.trim(),lower:f('lower').value.trim(),
      upper:f('upper').value.trim(),parameter:f('param').value,range:[f('min').valueAsNumber,f('max').valueAsNumber]};
    if(f('stencil').value)value.stencil=f('stencil').value;
    else value.region=f('region').value.trim().split(/[，,\s]+/).map(Number);
    const proof=proofs().find(r=>r.key===f('evidence').value);
    return proof?{op:'structure.bindOrder',id:proof.c.id,basis:proof.basis,value}:{op:'binding.set',kind:'crossing',value};
  }
  bind('preview',()=>preview(cmd()));bind('apply',async()=>{await dispatch(cmd());refresh();f('list').value=f('id').value;});
  bind('remove',()=>dispatch({op:'binding.remove',kind:'crossing',id:f('list').value}));bind('reset',restore);
  f('w').value=Math.round(model().view[2]);f('h').value=Math.round(model().view[3]);
  f('measure').hidden=document.body.dataset.live!=='true';
  const saveCoverage=value=>dispatch({op:'crossing.coverage',id:f('list').value,value});
  bind('measure',async()=>{
    f('measure').disabled=true;
    try{await saveCoverage(await service({op:'crossing.measureCoverage',rule:f('list').value,width:f('w').valueAsNumber,height:f('h').valueAsNumber}));}
    finally{f('measure').disabled=false;}
  });
  bind('open',()=>f('file').click());
  f('file').onchange=async()=>{try{if(f('file').files[0])await saveCoverage(JSON.parse(await f('file').files[0].text()));}catch(e){notify(e.message);}finally{f('file').value='';}};
  bind('clear',()=>saveCoverage(null));
  refresh.observe=r=>{const note=Object.values(r?.crossingIssues??{}).join(' · ');if(note!==f('issue').textContent)f('issue').textContent=note;
    const rule=pairs().find(c=>c.id===f('list').value),cache=rule?.coverage;
    const label=cache?'采样 '+cache.pixels.join(' × ')+(r?.crossingCoverage?.[rule.id]==='registered-pixels'?' · 当前已使用':' · 匹配画幅、姿态后使用'):'';
    if(f('coverage').textContent!==label)f('coverage').textContent=label;f('clear').disabled=!cache;
  };
  refresh();f('param').onchange();refresh.observe(observe());return refresh;
}
