export function mountHairMaterialPanel(parent,{model,connection,note,service,preview,dispatch,notify}){
  const box=document.createElement('details');parent.append(box);
  box.innerHTML='<summary>共同运动的填色</summary><button data-fill-measure>测量这对描边两侧的填色</button><label>导入填色测量<input data-fill-file type="file" accept=".json"></label><div data-fill-rows></div><output data-fill-status></output><button data-fill-preview>预览填色随动</button><button data-fill-apply>应用已复核的填色</button>';
  const q=k=>box.querySelector('[data-fill-'+k+']');let evidence=null;
  q('measure').hidden=document.body.dataset.live!=='true';
  function refresh(){
    const c=connection(),m=model(),bound=m.rig.curves?.some(r=>r.evidence?.continuation===c?.id);
    box.hidden=!c?.nativePairScope||!bound;if(box.hidden)return;
    if(evidence&&(evidence.connection!==c.id||evidence.sourceRevision!==m.revision)){
      evidence=null;q('rows').replaceChildren();
    }
    q('preview').disabled=q('apply').disabled=!evidence;
    const active=c.review?.materials?.selected.map(r=>r.target)??[];
    const info=evidence??c.review?.materials;
    const scope=info?.sourceMeasurement==='original-removal-and-single-source-alpha'?
      ' · 保留原画效果，逐件测量 '+info.candidateCountMeasured+' 个候选。原图含 '+info.unsupportedPaints+' 个无法单独着色的原件':'';
    q('status').textContent=(evidence?(evidence.suggested?'测量建议 '+evidence.suggested:'两端没有唯一填色归属，请核对源件'):'已复核填色 '+(active.join('、')||'0 件'))+scope;
  }
  function load(e){
    if(e?.basis!=='native-two-sided-fill-contribution'||e.connection!==connection()?.id||
        e.sourceRevision!==model().revision||!Array.isArray(e.candidates))throw Error('请选择当前连接与工程版本的填色测量');
    evidence=e;q('rows').replaceChildren();
    const previous=connection().review?.materials;
    for(const row of e.candidates){
      const label=document.createElement('label'),check=document.createElement('input');
      check.type='checkbox';check.value=row.target;
      check.checked=previous?previous.selected.some(r=>r.target===row.target):row.target===e.suggested;
      label.append(check,row.target+' · 两端边界支持 '+row.support.map(v=>Math.round(v.fraction*100)+'%').join(' / '));q('rows').append(label);
    }
    refresh();
  }
  function action(key,fn){q(key).onclick=async()=>{try{await fn();refresh();}catch(e){notify(e.message);}};}
  action('measure',async()=>{
    const c=connection(),scope=model().structure.hairTracks?.nativePairScopes?.[c.nativePairScope];
    q('measure').disabled=true;
    try{load(await service({op:'structure.measurePairMaterials',connection:c.id,pixelSize:scope?Math.max(scope.grid.w,scope.grid.h):768}));}
    finally{q('measure').disabled=false;}
  });
  q('file').onchange=async()=>{try{if(q('file').files[0])load(JSON.parse(await q('file').files[0].text()));}
    catch(e){notify(e.message);}finally{q('file').value='';}};
  function command(){
    if(!evidence)throw Error('请先测量并选择填色');
    const id=connection().id,targets=Array.from(q('rows').querySelectorAll('input:checked'),n=>n.value);
    return {op:'batch',expectRevision:model().revision,commands:[{op:'structure.pairMaterials',id,evidence,targets,
      note:note()||'在原稿中复核已选填色和两条描边的归属'},{op:'structure.bindConnection',id,materialsOnly:true}]};
  }
  action('preview',()=>preview(command()));action('apply',()=>dispatch(command()));return refresh;
}
