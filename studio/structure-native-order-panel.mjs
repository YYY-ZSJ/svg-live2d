import {depthBasis,materialInput,orderField} from './structure-material-input.mjs';
import {restImage} from './structure-rest-image.mjs';
import {element} from './svg-dom.mjs';
import {sourceFingerprint} from './source-identity.mjs';

export function addNativeOrderPanel(panel,{model,select,dispatch,service,notify}){
  const box=document.createElement('fieldset');panel.append(box);
  box.innerHTML='<legend>原图局部遮挡</legend><label>测量对象<select data-n="basis"><option value="nativeOrders">单个 SVG 绘图</option><option value="materialOrders">按当前材质归属测量</option><option value="borderDepth">边界推断（深度与原绘序）</option></select></label><label>遮挡采样长边（像素）<input data-n="side" type="number" min="32" max="2048" value="512"></label><button data-n="measure">测量原始 SVG</button><button data-n="open">导入测量</button><input type="file" accept=".json" hidden><label>前件与后件<select data-n="patch"></select></label><output data-n="stats"></output><div data-n="picture"></div><button data-n="front">选中前件</button><button data-n="behind">选中后件</button><label>原图复核依据<input data-n="note"></label><button data-n="confirmed">确认此处前后关系</button><button data-n="rejected">拒绝</button><button data-n="candidate">撤回复核</button>';
  const get=k=>box.querySelector('[data-n="'+k+'"]'),pick=get('patch'),file=box.querySelector('[type=file]'),measure=get('measure');
  let source=null,image=null,fp=null,rev=null,cached=null,optionsRevision=null;
  const kind=get('basis');let materials=null;
  const data=()=>model().structure?.[kind.value],selected=()=>data()?.candidates.find(c=>c.id===pick.value);
  function show(){
    const cache=data(),c=selected(),m=model();
    if(cache&&(rev!==m.revision||source!==m.source.svg)){fp=sourceFingerprint(m);materials=(m.structure?.materialOrders||m.structure?.borderDepth)?materialInput(m).materialFingerprint:null;rev=m.revision;source=m.source.svg;image=null;}
    const inferred=cache?.basis===depthBasis,grouped=cache&&orderField(cache.basis)!=='nativeOrders',stale=cache&&(fp!==cache.sourceFingerprint||(grouped&&materials!==cache.materialFingerprint));
    for(const key of ['front','behind','confirmed','rejected','candidate'])get(key).disabled=!c||stale;
    if(grouped&&c){
      get('front').disabled||=!c.frontSources.length;get('behind').disabled||=!c.visibleNeighbors.length;
    }
    get('behind').textContent=grouped?'选中邻近的可见后件':'选中后件';
    get('picture').replaceChildren();
    if(!cache){get('stats').textContent='';return;}
    if(stale){get('stats').textContent='原图、资源或材质归属已更改，请重新测量';return;}
    get('stats').textContent=cache.budget?.sceneAbstention?'画面使用特殊合成，当前测量拒判 · '+cache.budget.sceneAbstention:
      cache.candidates.length+' 处候选 · '+cache.trials.length+' 组方向测量'+(c?' · '+c.supportPixels+' 个支持像素 · '+c.status:'');
    if(!c)return;
    if(inferred)get('stats').textContent+=' · 单目深度与绘序同向，须复核';
    if(grouped)get('stats').textContent+=' · '+c.front+' 在 '+c.behind+' 前 · 源部件分类见结构面板';
    get('note').value=c.review?.note??'';
    image??=restImage(m);
    const [x,y,w,h]=cache.view,[pw,ph]=cache.pixelSize,sx=w/pw,sy=h/ph;
    const [x0,y0,x1,y1]=c.bounds,pad=Math.max(8*sx,8*sy,Math.max(x1-x0,y1-y0)/4);
    const svg=element('svg',{width:'100%',height:160,viewBox:[x0-pad,y0-pad,x1-x0+2*pad,y1-y0+2*pad].join(' '),'aria-label':inferred?'原图及局部推断的相接边界':'原图及青色局部贡献像素'});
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
  kind.onchange=()=>{cached=null;rev=null;measure.textContent=kind.value==='borderDepth'?'推断局部深度':'测量原始 SVG';refresh();};pick.onchange=show;panel.addEventListener('toggle',()=>{if(panel.open)refresh();});
  const action=(el,fn)=>el.addEventListener('click',async()=>{try{await fn();refresh();}catch(e){notify(e.message);}});
  measure.hidden=document.body.dataset.live!=='true';get('side').parentElement.hidden=measure.hidden;
  action(measure,async()=>{measure.disabled=true;try{await dispatch({op:'structure.nativeImport',value:await service({op:'structure.nativeMeasure',materials:kind.value==='materialOrders',borderDepth:kind.value==='borderDepth',side:get('side').valueAsNumber})});}finally{measure.disabled=false;}});
  get('open').onclick=()=>file.click();
  file.onchange=async()=>{try{if(file.files[0]){const value=JSON.parse(await file.files[0].text());await dispatch({op:'structure.nativeImport',value});kind.value=orderField(value.basis);kind.onchange();}}catch(e){notify(e.message);}finally{file.value='';}};
  for(const role of ['front','behind'])action(get(role),()=>{const c=selected(),id=orderField(data().basis)!=='nativeOrders'?(role==='front'?c.frontSources[0]:c.visibleNeighbors[0]):c[role];if(id)select(id);});
  for(const status of ['confirmed','rejected','candidate'])action(get(status),()=>dispatch({op:'structure.nativeReview',basis:data().basis,id:pick.value,status,note:get('note').value}));
  return refresh;
}
