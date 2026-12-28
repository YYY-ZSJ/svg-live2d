import {inspectSourceStrokes} from './source-stroke.mjs';
import {restImage} from './structure-rest-image.mjs';
import {element} from './svg-dom.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {mountRidgePanel} from './ridge-pair-panel.mjs';
import {mountSurfaceSpanPanel} from './surface-span-panel.mjs';
import {mountContourPanel} from './source-contour-panel.mjs';

export function mountSourceStrokePanel({host,model,selected,select,dispatch,preview,restore,notify,service}){
  host.innerHTML='<details><summary>检查遮挡下的原生笔触</summary><label>后方描边路径<input data-ss="back" placeholder="留空检索前件下的路径"></label><button data-ss="pickBack">取画布所选路径</button><label>前件或前件组<input data-ss="front"></label><button data-ss="pickFront">取画布所选前件</button><label>测量长边像素<input data-ss="size" type="number" min="16" max="2048" value="768"></label><button data-ss="measure">测量并记录原生弧段</button><label>已存检查<select data-ss="records"></select></label><label>查看笔触<select data-ss="stroke"></select></label><output data-ss="stats"></output><div data-ss="view"></div><label>发根端<select data-ss="root"><option value="start">路径起点</option><option value="end">路径终点</option></select></label><label>角度参数<input data-ss="parameter" value="hairMotion"></label><button data-ss="preview">预览整笔绑定</button> <button data-ss="cancel">退出预览</button> <button data-ss="bind">应用整笔绑定</button></details>';
  const el=k=>host.querySelector('[data-ss="'+k+'"]'),box=host.firstElementChild;
  const refreshRidges=mountRidgePanel({host,model,select,dispatch,service,notify,size:()=>el('size').valueAsNumber});
  const refreshSpans=mountSurfaceSpanPanel({host,model,select,dispatch,service,notify});
  const refreshContour=mountContourPanel(host,{model,selected,dispatch,preview,restore,notify});
  if(document.body.dataset.live==='true'){
    const guide=document.createElement('input'),label=document.createElement('label');guide.type='checkbox';label.append(guide,'核对现有色片的轮廓');el('measure').after(label);
    const guideNote=document.createElement('small');
    guideNote.textContent='勾选后保留端点附近的原始方向，核对实色描边的颜色、透明度和宽度。渐变、虚线及非等比缩放跳过样式比较。';
    label.after(guideNote);
    const pairs=document.createElement('button');pairs.textContent='从前件两侧的原稿端点寻找配对';
    el('measure').after(pairs);
    const scan=document.createElement('button'),choice=document.createElement('select'),record=document.createElement('button');
    scan.textContent='从整幅原稿寻找遮挡与端点';record.textContent='记录所选前件的配对';
    choice.setAttribute('aria-label','整图查到的前件');choice.hidden=record.hidden=true;pairs.after(scan,choice,record);
    let found=null;
    scan.onclick=async()=>{
      scan.disabled=true;choice.hidden=record.hidden=true;found=null;
      try{
        found=await service({op:'structure.nativePairs',whole:true,pixelSize:el('size').valueAsNumber,authoredOutlines:guide.checked});
        choice.replaceChildren(new Option('选择一组测量',''),...(found.automatic?[new Option('各领先前件一致支持的配对','/auto')]:[]),
          ...found.reports.map(r=>new Option(r.foreground+' · '+r.connections.length+' 对',r.foreground)));
        choice.value=found.automatic?'/auto':'';choice.hidden=record.hidden=!found.reports.length;
        notify('检查了 '+found.checkedMasks+' 个前件，'+found.rankedFronts.length+' 个有双侧端点，已测量 '+found.reports.length+' 组。'+
          (found.suggestedForeground?'当前建议 '+found.suggestedForeground:'没有唯一的自动建议。'));
      }catch(e){notify(e.message);}finally{scan.disabled=false;}
    };
    record.onclick=async()=>{
      try{
        const value=choice.value==='/auto'?found?.automatic:found?.reports.find(r=>r.foreground===choice.value);
        if(!value)throw Error('请先选择一条已测量的前件记录');
        await dispatch({op:'structure.nativePairImport',value});choice.hidden=record.hidden=true;found=null;
        notify('已记录整图候选，可在结构面板复核发纹归属与连接。');
      }catch(e){notify(e.message);}
    };
    pairs.onclick=async()=>{
      pairs.disabled=true;
      try{
        const value=await service({op:'structure.nativePairs',foreground:el('front').value,pixelSize:el('size').valueAsNumber,authoredOutlines:guide.checked});
        await dispatch({op:'structure.nativePairImport',value});
        notify('已检出 '+value.visible.length+' 条有原画贡献的笔触、'+value.connections.length+' 个配对。可在结构面板复核两片归属和发根方向。');
      }catch(e){notify(e.message);}finally{pairs.disabled=false;}
    };
  }
  const measured=document.createElement('label');measured.textContent='可复用的原生绘制关系';
  const order=document.createElement('select');measured.append(order);el('measure').before(measured);
  let cached=null,active=null,orders=null,ordersRev=-1,source=null,rev=-1,fp='',image=null;
  const row=()=>model().structure?.sourceStrokes?.find(r=>r.id===el('records').value);
  function show(){
    const rec=row(),m=model();el('view').replaceChildren();
    if(rec&&(rev!==m.revision||source!==m.source.svg)){fp=sourceFingerprint(m);rev=m.revision;source=m.source.svg;image=null;}
    const same=rec&&rec.sourceFingerprint===fp;
    if(active!==rec){
      active=rec;const list=rec?.strokes??[],count=s=>s.subpaths.reduce((n,p)=>n+(p.spans?.length??0),0);
      el('stroke').replaceChildren(...list.map(s=>new Option(s.target+' · '+count(s)+' 段',s.target)));
      const preferred=list.find(s=>s.target===el('back').value)??list.find(s=>count(s)>0);
      if(preferred)el('stroke').value=preferred.target;
    }
    const stroke=rec?.strokes.find(s=>s.target===el('stroke').value);
    for(const k of ['bind','preview'])el(k).disabled=!(same&&stroke?.subpaths.length===1&&stroke.subpaths[0].spans?.length);
    if(!same){el('stats').textContent=rec?'原图几何或资源已变化，请重新测量':'';return;}
    if(!stroke){el('stats').textContent='前件在此画幅没有匹配的后方描边路径';return;}
    const spans=stroke.subpaths.flatMap(s=>s.spans??[]);
    el('stats').textContent=stroke.withheld??('源件 '+stroke.target+' · 前件 '+rec.foreground+' · '+stroke.subpaths.length+' 条独立子路径 · '+spans.length+' 段有原画依据');
    if(!spans.length)return;
    let x=Infinity,y=Infinity,right=-Infinity,lower=-Infinity;
    for(const s of spans)for(const [px,py] of s.points){x=Math.min(x,px);y=Math.min(y,py);right=Math.max(right,px);lower=Math.max(lower,py);}
    const w=right-x,h=lower-y,pad=Math.max(12*rec.step,.3*Math.max(w,h));
    const svg=element('svg',{width:'100%',height:162,viewBox:[x-pad,y-pad,w+2*pad,h+2*pad].join(' '),'aria-label':'原稿和可验证的被遮描边弧段'});
    image??=restImage(m);const [sx,sy,sw,sh]=m.view;
    svg.append(element('image',{href:image,x:sx,y:sy,width:sw,height:sh,preserveAspectRatio:'none'}));
    for(const s of spans)svg.append(element('polyline',{points:s.points.map(p=>p.join(',')).join(' '),stroke:'#e36c29',
      'stroke-width':1.5*rec.step,'stroke-linecap':'round',fill:'none'}));
    el('view').append(svg);
  }
  function refresh(){
    refreshRidges();
    refreshSpans();
    refreshContour();
    const doc=model(),available=doc.structure?.nativeOrders;
    if(orders!==available||available&&ordersRev!==doc.revision){
      orders=available;ordersRev=doc.revision;const old=order.value;order.replaceChildren(new Option('使用上方路径和前件',''));
      for(const r of available?.candidates??[])if(r.status!=='rejected')order.add(new Option(r.front+' / '+r.behind,r.id));
      if([...order.options].some(o=>o.value===old))order.value=old;
      measured.hidden=order.options.length===1;
    }
    const list=doc.structure?.sourceStrokes??[];
    if(list!==cached){const old=el('records').value;cached=list;
      el('records').replaceChildren(...list.map(r=>new Option(r.foreground+' / '+r.strokes.map(s=>s.target).join(', '),r.id)));
      if(list.some(r=>r.id===old))el('records').value=old;else if(list.length)el('records').value=list.at(-1).id;}
    if(box.open)show();
  }
  function action(k,fn){el(k).onclick=async()=>{try{await fn();show();}catch(e){notify(e.message);}};}
  action('pickBack',()=>{el('back').value=selected()??'';});action('pickFront',()=>{el('front').value=selected()??'';});
  action('measure',async()=>{
    const button=el('measure');button.disabled=true;
    try{const query=order.value?{localOrder:order.value}:{target:el('back').value,foreground:el('front').value};
      const v=await inspectSourceStrokes(model(),{...query,pixelSize:el('size').valueAsNumber});
      await dispatch({op:'structure.strokeImport',value:v});el('records').value=v.id;}
    finally{button.disabled=false;}
  });
  function command(){return {op:'structure.bindSourceStroke',id:row().id,target:el('stroke').value,root:el('root').value,parameter:el('parameter').value};}
  action('preview',()=>preview(command()));action('cancel',restore);action('bind',()=>dispatch(command()));
  el('records').onchange=show;el('stroke').onchange=show;box.addEventListener('toggle',refresh);refresh();return refresh;
}
