import {element,importDrawing} from './svg-dom.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {selectionInBox} from './vector-selection.mjs';

export function mountSelectionPanel({host,model,index,selected,svg,getSelection,setSelection,dispatch,notify}) {
  const panel=document.createElement('details');host.append(panel);
  panel.innerHTML='<summary>多选与对齐</summary><button data-edit>在画布上框选</button><button data-add>加入当前对象</button><button data-clear>清空多选</button><output data-ids aria-label="多选对象"></output><label>框选范围<select data-hit><option value="contains">完整包含</option><option value="intersects">与框相交</option></select></label><label>对齐方式<select data-edge></select></label><label>对齐参照<select data-relative><option value="selection">所选整体</option><option value="page">工程画幅</option><option value="key">当前对象</option></select></label><button data-align>对齐所选</button><label>分布方向<select data-axis><option value="x">水平</option><option value="y">垂直</option></select></label><button data-distribute>等间距分布</button><label>水平位移<input type="number" step="any" value="0" data-x></label><label>垂直位移<input type="number" step="any" value="0" data-y></label><button data-move>移动所选</button>';
  const q=id=>panel.querySelector('[data-'+id+']');
  const coverage=document.createElement('small');panel.append(coverage);
  for(const [key,label] of [['left','左边'],['center-x','水平中心'],['right','右边'],['top','上边'],['center-y','垂直中心'],['bottom','下边']])q('edge').add(new Option(label,key));
  let stage,root,guides,marks,marquee,drag,artModel,artRevision,entries;
  const ids=()=>getSelection();
  const run=fn=>async e=>{try{await fn(e);refresh();}catch(err){notify(err.message);}};
  const choose=async next=>{await setSelection([...new Set(next)]);};
  q('align').onclick=run(()=>dispatch({op:'selection.align',ids:ids(),edge:q('edge').value,relativeTo:q('relative').value==='key'?selected():q('relative').value}));
  q('distribute').onclick=run(()=>dispatch({op:'selection.distribute',ids:ids(),axis:q('axis').value}));
  q('move').onclick=run(()=>dispatch({op:'selection.move',ids:ids(),dx:q('x').valueAsNumber,dy:q('y').valueAsNumber}));
  q('add').onclick=run(()=>{if(!selected())throw Error('请先选择一个源对象');return choose([...ids(),selected()]);});
  q('clear').onclick=run(()=>choose([]));
  function rectangle(bounds,color) {
    const [x,y,r,b]=bounds;
    return element('rect',{x,y,width:Math.max(0,r-x),height:Math.max(0,b-y),fill:'none',stroke:color,'stroke-width':1.5,'vector-effect':'non-scaling-stroke'});
  }
  function point(event) {
    const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(guides.getScreenCTM().inverse());return [p.x,p.y];
  }
  function finish(event) {
    if(!drag||drag.pointer!==event.pointerId)return;
    const {start,client,hit,add,subtract}=drag,end=point(event);drag=null;marquee.replaceChildren();
    if(event.type==='pointercancel')return;
    const click=Math.hypot(event.clientX-client[0],event.clientY-client[1])<4;
    const found=click?(hit?[hit]:[]):selectionInBox({entries},[...start,...end],q('hit').value);
    const old=ids(),merged=subtract?old.filter(id=>!found.includes(id))
      :add?(click&&old.includes(hit)?old.filter(id=>id!==hit):[...old,...found]):found;
    return choose(merged);
  }
  function openStage(){
    const board=svg().parentElement.parentElement;
    stage=document.createElement('div');stage.dataset.vectorSelection='';stage.setAttribute('aria-label','静止原稿多选');
    stage.style.cssText='position:absolute;inset:0;z-index:4;touch-action:none;cursor:crosshair;background:white';
    board.append(stage);
    const ui=stage.attachShadow({mode:'open'}),art=document.createElement('div');
    art.style.cssText='position:absolute;inset:0';ui.append(art);root=art.attachShadow({mode:'open'});
    guides=element('svg',{'aria-hidden':'true'});guides.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    marks=element('g');marquee=element('g');guides.append(marks,marquee);ui.append(guides);
    stage.onpointerdown=run(e=>{
      if(e.button!==0||drag)return;
      const hit=e.composedPath().find(n=>n?.id&&n!==root.firstElementChild&&index().has(n.id))?.id;
      drag={pointer:e.pointerId,start:point(e),client:[e.clientX,e.clientY],hit,add:e.shiftKey,subtract:e.altKey};
      stage.setPointerCapture(e.pointerId);e.preventDefault();
    });
    stage.onpointermove=e=>{
      if(!drag||e.pointerId!==drag.pointer)return;
      const [x,y]=point(e),[sx,sy]=drag.start;
      const rect=rectangle([Math.min(sx,x),Math.min(sy,y),Math.max(sx,x),Math.max(sy,y)],'#067a98');
      rect.setAttribute('fill','#067a9812');marquee.replaceChildren(rect);
    };
    stage.onpointerup=run(finish);stage.onpointercancel=run(finish);
    stage.onlostpointercapture=()=>{drag=null;marquee.replaceChildren();};
    artModel=null;
    notify('在原稿上点击或拖框，Shift 增选，Alt 减选。');
  }
  function closeStage(){
    stage?.remove();stage=null;drag=null;coverage.textContent='';q('edit').textContent='在画布上框选';q('edit').setAttribute('aria-pressed','false');
  }
  q('edit').onclick=run(()=>{if(stage)closeStage();else openStage();});
  panel.addEventListener('toggle',()=>{if(!panel.open)closeStage();});
  host.addEventListener('toggle',()=>{if(host.tagName==='DETAILS'&&!host.open)closeStage();});
  function refresh(){
    const current=ids(),m=model();
    q('ids').textContent=current.length?current.join('、'):'尚未选中对象';
    q('align').disabled=q('move').disabled=!current.length;q('distribute').disabled=current.length<3;
    if(!stage)return;
    if(artModel!==m||artRevision!==m.revision){
      if(drag){const {pointer}=drag;drag=null;if(stage.hasPointerCapture(pointer))stage.releasePointerCapture(pointer);marquee.replaceChildren();}
      const artwork=importDrawing(root,m.source.svg,m.view,m.resources);
      guides.setAttribute('viewBox',m.view.join(' '));
      guides.setAttribute('preserveAspectRatio',artwork.getAttribute('preserveAspectRatio')??'xMidYMid meet');
      entries=layoutGeometry(m,index()).entries;artModel=m;artRevision=m.revision;
      coverage.textContent=[...entries.values()].some(it=>it.error)?'部分对象缺少可测量的源几何，可通过点击或对象 ID 选择。':'';
    }
    marks.replaceChildren(...current.map(id=>entries.get(id)?.bounds).filter(Boolean).map(b=>rectangle(b,'#0571bd')));
    q('edit').textContent='结束画布框选';q('edit').setAttribute('aria-pressed','true');
  }
  return refresh;
}
