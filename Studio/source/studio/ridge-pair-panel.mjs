import {element} from './svg-dom.mjs';
import {restImage} from './structure-rest-image.mjs';
import {oneRidgeObservation,matchingNativePair} from './ridge-pair-review.mjs';
import {sourceFingerprint} from './source-identity.mjs';

export function mountRidgePanel({host,model,select,dispatch,service,notify,size}){
  const box=document.createElement('details');
  box.innerHTML='<summary>从整幅像素检查细线遮挡</summary><div data-r="map"></div><button data-r="whole">扫描整图像素</button> <button data-r="local">检查图中点选的前件</button><label>候选或已存判断<select data-r="rows"></select></label><output data-r="info"></output><label>判断<select data-r="decision"><option value="uncertain">仍有歧义</option><option value="plausible">符合原画线索</option><option value="rejected">排除</option></select></label><label>局部依据<input data-r="note"></label><button data-r="save">保存局部判断</button> <button data-r="native">向原稿核对两个可编辑笔触</button>';
  host.append(box);
  const el=k=>box.querySelector('[data-r="'+k+'"]');
  const method=document.createElement('select'),label=document.createElement('label');label.textContent='切口观察方式';
  method.add(new Option('细线中心与切向','ridges'));method.add(new Option('沿遮挡边缘追踪色纹','contour-contacts'));
  method.add(new Option('遮挡边缘与可见发材质（需本机动漫模型）','semantic-contacts'));
  method.add(new Option('只将双端支持头发的连线列为候选','semantic-supported'));
  label.append(method);el('whole').before(label);
  const live=document.body.dataset.live==='true',rows=el('rows');
  label.hidden=!live;
  for(const k of ['whole','local','native'])el(k).hidden=!live;
  const reveal=document.createElement('button'),pick=document.createElement('button');
  reveal.textContent='临时移开前件核对原画';pick.textContent='选中已核实的现有绘片';
  reveal.hidden=!live;pick.hidden=true;box.append(reveal,pick);
  let entries=[],point=null,revision=-1,report=null,base=null,source=null,busy=false;
  const current=()=>entries[rows.selectedIndex];
  function picture(){
    const doc=model(),[x,y,w,h]=doc.view,v=current()?.value;
    const svg=element('svg',{width:'100%',height:178,viewBox:doc.view.join(' '),'aria-label':'点击完整原画指定局部前件'});
    if(source!==doc.source.svg||!base){source=doc.source.svg;base=restImage(doc);}
    svg.append(element('image',{href:base,x,y,width:w,height:h,preserveAspectRatio:'none'}));
    const line=Math.max(w,h)/260;
    if(v){
      for(const p of v.pieces)svg.append(element('polyline',{points:p.points.map(q=>q.join(',')).join(' '),
        fill:'none',stroke:'#52b7dd','stroke-width':line}));
      const [a,b,c,d]=v.cubic;
      svg.append(element('path',{d:'M'+a+' C'+b+' '+c+' '+d,fill:'none',stroke:'#ed6825','stroke-width':line,'stroke-dasharray':[line*2,line].join(' ')}));
      const route=current()?.nativeObservation?.nativePixelRoute;
      if(route)svg.append(element('polyline',{points:route.points.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#258d68','stroke-width':line*.7}));
    }
    if(point)svg.append(element('circle',{cx:point[0],cy:point[1],r:line*2,fill:'none',stroke:'#ae397b','stroke-width':line}));
    svg.onclick=e=>{
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      if(p.x<x||p.y<y||p.x>=x+w||p.y>=y+h)return;
      point=[p.x,p.y];picture();buttons();
    };
    el('map').replaceChildren(svg);
  }
  function buttons(){
    const row=current();
    el('whole').disabled=busy;el('local').disabled=busy||!point;el('save').disabled=busy||!row;
    el('native').disabled=busy||!row?.value?.visibleFrontId||!!row.id;
    reveal.disabled=busy||!row?.id||!row?.value?.visibleFrontId;
    pick.hidden=row?.nativeObservation?.status!=='existing-paint';
  }
  function show(){
    const row=current(),v=row?.value;buttons();
    el('info').textContent=v?'两侧可见表面 '+v.pieces.map(p=>(p.visibleOwner??'未知')+' '+Math.round(100*p.visibleOwnerShare)+'%').join(' / ')+
      (v.otherVisibleRoute?'。另有一条可见的同色连接，隐藏桥仍有歧义。':'。蓝线来自像素，橙虚线是待复核的隐藏曲线。'):(report?'当前检查未提出配对。':'选择整图扫描，或在图上点选遮挡物。');
    if(v?.semanticEvidence){
      const e=v.semanticEvidence,labels={hair:'头发',accessory:'饰品',face:'面部',skin:'皮肤',clothing:'衣物',body:'躯体',unknown:'未知'};
      el('info').textContent+=' 模型对两侧可见线段的判断为'+e.sides.map(s=>labels[s.supported]).join('／')+'。';
      if(v.demotedByVisibleMaterial)el('info').textContent+='两端都支持其他材质，已列在备选中。';
      if(v.missingHairSupport)el('info').textContent+='双端头发证据不足，仍可从备选复核。';
    }
    const observed=row?.nativeObservation;
    if(observed)el('info').textContent+=' '+observed.reason+'。'+(observed.nativePixelRoute?
      '绿线是实际揭开的连续像素。橙色预测曲线符合原画的采样占 '+Math.round(100*observed.fractionWithExpectedSource)+'%。':'');
    el('decision').value=row?.decision??'uncertain';el('note').value=row?.note??'';
    picture();
  }
  function list(){
    const saved=(model().structure?.ridgeReviews??[]).map(r=>({id:r.id,value:r.observation,decision:r.decision,note:r.note,nativeObservation:r.nativeObservation}));
    const inferred=report?.fronts.flatMap(f=>[...f.accepted,...f.alternatives].map(p=>({value:oneRidgeObservation(report,f,p)})))??[];
    entries=[...inferred,...saved];
    rows.replaceChildren(...entries.map((r,i)=>new Option((r.id?'已存 · ':'')+(r.value.status==='inferred'?'候选':'备选')+' '+(i+1)+' · '+(r.value.visibleFrontId??'像素前件'),String(i))));
    show();
  }
  async function search(local){
    const op={op:'structure.rgbPairs',pixelSize:size(),method:method.value};
    if(local){if(!point)throw Error('请点击画中的前件');op.point=point;}
    const value=await service(op);
    if(value.sourceRevision!==model().revision)throw Error('测量期间工程有新修改，请重新检索');
    report=value;list();
    notify('从 RGB 得到 '+entries.filter(r=>!r.id).length+' 组候选，预算外有 '+report.omittedRegions+' 个平色色块。');
  }
  async function save(){
    const r=current();if(!r)throw Error('请选择候选');
    await dispatch({op:'structure.ridgeReview',...(r.id?{id:r.id}:{value:r.value}),decision:el('decision').value,note:el('note').value});
  }
  async function checkSource(){
    const v=current()?.value;if(!v)throw Error('请选择本次观测');
    const native=await service({op:'structure.nativePairs',foreground:v.visibleFrontId,pixelSize:Math.max(...v.pixelSize)});
    const match=matchingNativePair(v,native);
    if(!match)throw Error('两侧缺少唯一的可编辑原生笔触证据，可以保存判断并继续局部拆分。');
    await dispatch({op:'structure.nativePairImport',value:native});
    notify('已核对可编辑连接 '+match.part+' / '+match.owner+'，可在结构面板复核身份并绑定。');
  }
  async function checkPaint(){
    const value=await service({op:'structure.ridgePaint',review:current().id});
    await dispatch({op:'structure.ridgePaintImport',value});notify(value.reason);
  }
  pick.onclick=async()=>{
    const v=current()?.nativeObservation;
    if(v?.sourceFingerprint!==sourceFingerprint(model())){notify('原稿已修改，请重新核对绘片');return;}
    if(v?.target)try{await select(v.target);}catch(e){notify(e.message);}
  };
  for(const [button,fn] of [[el('whole'),()=>search(false)],[el('local'),()=>search(true)],[el('save'),save],[el('native'),checkSource],[reveal,checkPaint]])
    button.onclick=async()=>{try{busy=true;buttons();await fn();}catch(e){notify(e.message);}finally{busy=false;buttons();}};
  rows.onchange=show;
  function refresh(){
    if(!box.open||revision===model().revision)return;
    revision=model().revision;
    if(report&&report.sourceRevision!==revision)report=null;
    source=null;list();
  }
  box.addEventListener('toggle',refresh);return refresh;
}
