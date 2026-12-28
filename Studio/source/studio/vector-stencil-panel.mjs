import {element} from './svg-dom.mjs';
import {effectiveStyle} from './vector-style.mjs';
import {stencilGeometry} from './vector-stencil.mjs';

const html='<summary>制作剪裁或蒙版</summary><label>资源种类<select data-kind><option value="clipPath">剪裁</option><option value="mask">蒙版</option></select></label><label>剪裁或蒙版 ID<input data-resource list="svg-stencils"></label><datalist id="svg-stencils"></datalist><label>资源内形状 ID<input data-shape list="stencil-shapes"></label><datalist id="stencil-shapes"></datalist><label>形状类型<select data-tag><option value="rect">矩形</option><option value="ellipse">椭圆</option><option value="circle">圆</option><option value="path">路径</option></select></label><label>内容坐标<select data-units><option value="userSpaceOnUse">对象局部用户坐标</option><option value="objectBoundingBox">对象边界框 0–1</option></select></label><div data-board></div><small>拖动两角绘制形状，也可直接修改几何值。</small><label>形状几何（JSON）<textarea rows="2" data-attrs></textarea></label><label>孔洞规则<select data-rule><option value="nonzero">非零环绕</option><option value="evenodd">奇偶</option></select></label><div data-mask><label>蒙版模式<select data-mode><option value="luminance">亮度</option><option value="alpha">透明度</option></select></label><label>形状填色<input data-fill value="white"></label><label>形状不透明度<input type="number" min="0" max="1" step=".05" data-opacity value="1"></label><label>蒙版有效区域（JSON，可留空）<textarea rows="2" data-region></textarea></label></div><label>嵌套剪裁 ID（可留空）<input data-clip list="svg-stencils"></label><label>应用对象 ID（可留空）<input data-target></label><button data-use>取当前选中对象</button><button data-try>预览剪裁或蒙版</button><button data-cancel>返回工程图形</button><button data-save>保存资源和应用</button><button data-apply>应用已有资源</button>';

function boxGeometry(tag,a,b){
  const x=Math.min(a[0],b[0]),y=Math.min(a[1],b[1]),w=Math.abs(a[0]-b[0]),h=Math.abs(a[1]-b[1]);
  if(tag==='ellipse')return {cx:x+w/2,cy:y+h/2,rx:w/2,ry:h/2};
  if(tag==='circle')return {cx:x+w/2,cy:y+h/2,r:Math.min(w,h)/2};
  if(tag==='path')return {d:'M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'Z'};
  return {x,y,width:w,height:h};
}
function mountCanvas(q,bounds){
  const board=element('svg',{'aria-label':'剪裁蒙版形状画布'});q('board').append(board);
  board.style.cssText='width:100%;height:160px;display:block;background:#e5eeef;touch-action:none';
  let start=null;
  function draw(){
    board.setAttribute('viewBox',bounds().join(' '));board.replaceChildren();
    let attrs;try{attrs=JSON.parse(q('attrs').value);}catch{return;}
    const tag=q('tag').value,geometry=Object.fromEntries(stencilGeometry[tag].filter(k=>attrs?.[k]!==undefined).map(k=>[k,attrs[k]]));
    const shape=element(tag,{...geometry,fill:'#c5dfe0',stroke:'#31596d','stroke-width':1.5,'vector-effect':'non-scaling-stroke'});
    board.append(shape);
  }
  const local=e=>{const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(board.getScreenCTM().inverse());return [p.x,p.y];};
  function update(e){q('attrs').value=JSON.stringify(boxGeometry(q('tag').value,start,local(e)));draw();}
  board.onpointerdown=e=>{if(e.button!==0)return;start=local(e);board.setPointerCapture(e.pointerId);};
  board.onpointermove=e=>{if(start)update(e);};
  board.onpointerup=e=>{if(start)update(e);start=null;};
  board.onpointercancel=()=>{start=null;};
  return draw;
}
export function mountStencilPanel({host,model,index,svg,selected,dispatch,notify,preview,restore}){
  const panel=document.createElement('details');panel.innerHTML=html;host.append(panel);
  for(const label of panel.querySelectorAll('label'))label.lastElementChild.setAttribute('aria-label',label.firstChild.textContent);
  const q=id=>panel.querySelector('[data-'+id+']'),bounds=()=>q('units').value==='objectBoundingBox'?[0,0,1,1]:model().view;
  const draw=mountCanvas(q,bounds);
  function resetShape(){
    const [x,y,w,h]=bounds();q('attrs').value=JSON.stringify(boxGeometry(q('tag').value,[x+w/4,y+h/4],[x+3*w/4,y+3*h/4]));draw();
  }
  const options=(list,ids)=>list.replaceChildren(...ids.map(id=>new Option(id,id)));
  function existing(){return index().get(q('resource').value.trim());}
  function loadShape(){
    const id=q('shape').value.trim(),n=existing()?.slice(2).find(c=>c?.[1]?.id===id);if(!n||!Object.hasOwn(stencilGeometry,n[0]))return;
    const a=n[1];q('tag').value=n[0];
    q('attrs').value=JSON.stringify(Object.fromEntries(stencilGeometry[n[0]].filter(k=>a[k]!==undefined).map(k=>[k,a[k]])));
    const style=name=>effectiveStyle(svg(),id,name)||a[name];
    q('fill').value=style('fill')??'white';q('opacity').value=style('opacity')??'1';
    q('rule').value=style(existing()[0]==='mask'?'fill-rule':'clip-rule')??'nonzero';draw();
  }
  function loadResource(){
    const n=existing();if(!n||!['clipPath','mask'].includes(n[0]))return;
    const [kind,a]=n,mask=kind==='mask';q('kind').value=kind;q('mask').hidden=!mask;
    q('units').value=a[mask?'maskContentUnits':'clipPathUnits']??'userSpaceOnUse';
    const clip=effectiveStyle(svg(),a.id,'clip-path');q('clip').value=clip.match(/^url\(#(.+)\)$/)?.[1]??'';
    q('mode').value=effectiveStyle(svg(),a.id,'mask-type')||'luminance';
    q('region').value=JSON.stringify(Object.fromEntries([['units','maskUnits'],...['x','y','width','height'].map(k=>[k,k])].filter(([,k])=>a[k]!==undefined).map(([f,k])=>[f,a[k]])));
    const childIds=n.slice(2).filter(c=>Array.isArray(c)&&Object.hasOwn(stencilGeometry,c[0])&&c[1].id).map(c=>c[1].id);
    options(panel.querySelector('#stencil-shapes'),childIds);
    if(childIds.length&&!childIds.includes(q('shape').value))q('shape').value=childIds[0];
    loadShape();draw();
  }
  const val=k=>q(k).value.trim();
  function command(){
    const mask=val('kind')==='mask',shape={id:val('shape'),tag:val('tag'),attrs:JSON.parse(val('attrs')),rule:val('rule')};
    if(mask){shape.fill=val('fill');shape.opacity=q('opacity').valueAsNumber;}
    const cmd={op:'stencil.set',id:val('resource'),kind:val('kind'),units:val('units'),shape};
    if(val('clip'))cmd.clip=val('clip');else if(existing())cmd.clip=null;
    if(mask){cmd.maskType=val('mode');if(val('region'))cmd.region=JSON.parse(val('region'));}
    if(val('target'))cmd.target=val('target');return cmd;
  }
  const act=(key,fn)=>q(key).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};
  act('use',()=>{q('target').value=selected()??'';});
  act('save',()=>dispatch(command()));act('try',()=>preview(command()));act('cancel',restore);
  act('apply',()=>dispatch({op:'stencil.apply',id:val('resource'),target:val('target')}));
  q('resource').onchange=loadResource;q('shape').onchange=loadShape;
  q('kind').onchange=()=>{q('mask').hidden=val('kind')!=='mask';};
  q('tag').onchange=q('units').onchange=resetShape;q('attrs').oninput=draw;
  let last=-1;
  function refresh(){
    if(!panel.open||last===model().revision)return;last=model().revision;
    options(panel.querySelector('#svg-stencils'),[...index()].filter(([,n])=>n[0]==='clipPath'||n[0]==='mask').map(([id])=>id));
    if(!q('attrs').value)resetShape();
  }
  panel.ontoggle=refresh;q('mask').hidden=true;return refresh;
}
