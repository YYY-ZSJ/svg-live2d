import {svgXml} from './model.mjs';
import {element} from './svg-dom.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {materializeResources} from './release-resources.mjs';

function restImage(model){
  const doc=new DOMParser().parseFromString(svgXml(model.source.svg),'image/svg+xml'),root=doc.documentElement;
  materializeResources(root,model.resources);
  root.setAttribute('viewBox',model.view.join(' '));root.setAttribute('width',model.view[2]);root.setAttribute('height',model.view[3]);
  root.setAttribute('preserveAspectRatio','none');
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(root));
}

export function addNativeOrderPanel(panel,{model,select,dispatch,service,notify}){
  const box=document.createElement('fieldset');panel.append(box);
  box.innerHTML='<legend>原图局部遮挡</legend><button data-n="measure">测量原始 SVG</button><button data-n="open">导入测量</button><input type="file" accept=".json" hidden><label>前件与后件<select data-n="patch"></select></label><output data-n="stats"></output><div data-n="picture"></div><button data-n="front">选中前件</button><button data-n="behind">选中后件</button><label>原图复核依据<input data-n="note"></label><button data-n="confirmed">确认此处前后关系</button><button data-n="rejected">拒绝</button><button data-n="candidate">撤回复核</button>';
  const get=k=>box.querySelector('[data-n="'+k+'"]'),pick=get('patch'),file=box.querySelector('[type=file]'),measure=get('measure');
  let source=null,image=null,fp=null,rev=null,cached=null,optionsRevision=null;
  const data=()=>model().structure?.nativeOrders,selected=()=>data()?.candidates.find(c=>c.id===pick.value);
  function show(){
    const cache=data(),c=selected(),m=model();
    if(cache&&(rev!==m.revision||source!==m.source.svg)){fp=sourceFingerprint(m);rev=m.revision;source=m.source.svg;image=null;}
    const stale=cache&&fp!==cache.sourceFingerprint;
    for(const key of ['front','behind','confirmed','rejected','candidate'])get(key).disabled=!c||stale;
    get('picture').replaceChildren();
    if(!cache){get('stats').textContent='';return;}
    if(stale){get('stats').textContent='原图或资源已更改，请重新测量';return;}
    get('stats').textContent=cache.budget?.sceneAbstention?'画面使用特殊合成，当前测量拒判 · '+cache.budget.sceneAbstention:
      cache.candidates.length+' 处候选 · '+cache.trials.length+' 组方向测量'+(c?' · '+c.supportPixels+' 个支持像素 · '+c.status:'');
    if(!c)return;
    get('note').value=c.review?.note??'';
    image??=restImage(m);
    const [x,y,w,h]=cache.view,[pw,ph]=cache.pixelSize,sx=w/pw,sy=h/ph;
    const [x0,y0,x1,y1]=c.bounds,pad=Math.max(8*sx,8*sy,Math.max(x1-x0,y1-y0)/4);
    const svg=element('svg',{width:'100%',height:160,viewBox:[x0-pad,y0-pad,x1-x0+2*pad,y1-y0+2*pad].join(' '),'aria-label':'原图及青色局部贡献像素'});
    const mask=c.runs.map(([row,left,end])=>'M'+left+' '+row+'h'+(end-left)+'v1H'+left+'z').join(' ');
    svg.append(element('image',{href:image,x,y,width:w,height:h,preserveAspectRatio:'none'}),
      element('path',{d:mask,transform:'translate('+x+' '+y+') scale('+sx+' '+sy+')',fill:'#11d8d2',opacity:.7}));
    get('picture').append(svg);
  }
  function refresh(){
    const cache=data();
    if(cache!==cached||optionsRevision!==model().revision){const prev=pick.value;cached=cache;optionsRevision=model().revision;
      pick.replaceChildren(...(cache?.candidates??[]).map(c=>new Option(c.front+' → '+c.behind+' · '+c.status,c.id)));
      if(cache?.candidates.some(c=>c.id===prev))pick.value=prev;
    }
    if(panel.open)show();
  }
  pick.onchange=show;panel.addEventListener('toggle',()=>{if(panel.open)refresh();});
  const action=(el,fn)=>el.addEventListener('click',async()=>{try{await fn();refresh();}catch(e){notify(e.message);}});
  measure.hidden=document.body.dataset.live!=='true';
  action(measure,async()=>{measure.disabled=true;try{await dispatch({op:'structure.nativeImport',value:await service({op:'structure.nativeMeasure'})});}finally{measure.disabled=false;}});
  get('open').onclick=()=>file.click();
  file.onchange=async()=>{try{if(file.files[0])await dispatch({op:'structure.nativeImport',value:JSON.parse(await file.files[0].text())});refresh();}catch(e){notify(e.message);}finally{file.value='';}};
  for(const role of ['front','behind'])action(get(role),()=>select(selected()[role]));
  for(const status of ['confirmed','rejected','candidate'])action(get(status),()=>dispatch({op:'structure.nativeReview',id:pick.value,status,note:get('note').value}));
  return refresh;
}
