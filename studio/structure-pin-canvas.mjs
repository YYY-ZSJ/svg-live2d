import {element,importDrawing} from './svg-dom.mjs';
import {unionBounds} from './vector-layout-geometry.mjs';
import {scenePoint} from './modeling-chain-view.mjs';
import {highlight,reviewFrame} from './structure-compare-view.mjs';

function bounds(svg,node){
  const {x,y,width,height}=node.getBBox(),map=svg.getScreenCTM().inverse().multiply(node.getScreenCTM());
  const points=[[x,y],[x+width,y],[x,y+height],[x+width,y+height]].map(p=>new DOMPoint(...p).matrixTransform(map));
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}

// Work in the unposed SVG. A press selects a paint, a drag sets its axis,
// so the pivot can be outside the paint or under a different drawing.
export function pinCanvas(host,model,{choose,change,focus,windowSelected,extend}){
  const svg=importDrawing(host.attachShadow({mode:'open'}),model.source.svg,model.view,model.resources);
  svg.setAttribute('aria-label','换绑原稿');
  svg.style.cssText='display:block;touch-action:none;cursor:crosshair;user-select:none';
  const marks=element('g',{'pointer-events':'none'});svg.append(marks);
  let nodes=[],resetTint,drag,axis,region,mode='axis',frame=model.view;
  function paint(a,box=region){
    marks.replaceChildren();
    const transform=svg.getScreenCTM(),r=6/Math.hypot(transform.a,transform.b);
    if(box){
      const [x,y,right,bottom]=box;
      marks.append(element('rect',{x,y,width:right-x,height:bottom-y,stroke:'#057d70','stroke-width':r*.32,
        'stroke-dasharray':[r,r/2].join(' '),fill:'#45cfb4','fill-opacity':.08}));
    }
    if(!a)return;
    const {root:[x,y],tip:[u,v]}=a;
    marks.append(element('line',{x1:x,y1:y,x2:u,y2:v,stroke:'#173951','stroke-width':r*.72}),
      element('line',{x1:x,y1:y,x2:u,y2:v,stroke:'#63efd1','stroke-width':r*.37}),
      element('circle',{cx:x,cy:y,r,stroke:'#183850','stroke-width':r*.36,fill:'#fff'}),
      element('circle',{cx:u,cy:v,r:r*.72,stroke:'#183850','stroke-width':r*.32,fill:'#56ebc8'}));
  }
  function setFrame(local){
    // Keep half a paint width around the selection for a wrist or ankle outside its outline.
    const box=local&&nodes.length?unionBounds(nodes.map(n=>bounds(svg,n))):null;
    frame=box?reviewFrame(model.view,{bounds:box,candidates:axis?[{displayAxis:axis}]:[]},.5):model.view;
    svg.setAttribute('viewBox',frame.join(' '));paint(axis);focus(frame);
  }
  function select(ids,suggested=false,keep=false){
    const next=(Array.isArray(ids)?ids:[ids]).map(id=>id&&svg.getElementById(id));
    if(next.some(n=>!n||n===svg||!(n instanceof SVGGraphicsElement)||n.closest('defs,mask,pattern,symbol,clipPath')))return;
    const keys=next.map(n=>n.id);
    resetTint?.();nodes=next;
    resetTint=keys.length?highlight(svg,keys):null;
    if(!keep||!keys.length)axis=null;
    paint(axis);choose(keys,axis,suggested);return true;
  }
  function pick(id,toggle){
    if(!toggle||!id)return select(id);
    const ids=nodes.map(n=>n.id);
    return select(ids.includes(id)?ids.filter(key=>key!==id):ids.concat(id),false,true);
  }
  svg.onclick=e=>e.preventDefault();
  svg.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    const hit=e.target.closest(e.shiftKey?'g[id]':'[id]');
    drag={id:e.pointerId,toggle:e.ctrlKey||e.metaKey||extend(),hit:hit!==svg?hit?.id:null,x:e.clientX,y:e.clientY,root:scenePoint(svg,e)};
    svg.setPointerCapture(e.pointerId);e.preventDefault();
  };
  function boxAt(e){
    const [x,y]=drag.root,[u,v]=scenePoint(svg,e);
    return [Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v)];
  }
  function moved(e){return Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>3;}
  function setAxis(a){axis=a;paint(axis);change(axis);}
  svg.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    if(mode==='window')paint(axis,boxAt(e));
    else if(mode==='root'&&axis)paint({root:scenePoint(svg,e),tip:axis.tip});
    else if(nodes.length&&moved(e))paint({root:drag.root,tip:scenePoint(svg,e)});
  };
  svg.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    const prev=drag,draw=moved(e),box=mode==='window'?boxAt(e):null;
    drag=null;
    if(box){paint(axis);windowSelected(box);}
    else if(mode==='root'&&axis)setAxis({root:scenePoint(svg,e),tip:axis.tip});
    else if(nodes.length&&draw)setAxis({root:prev.root,tip:scenePoint(svg,e)});
    else pick(prev.hit,prev.toggle);
  };
  svg.onlostpointercapture=e=>{if(drag?.id===e.pointerId){drag=null;paint(axis);}};
  return {select,setFrame,setAxis,
    setMode(value){mode=value;},
    setWindow(value){region=value;paint(axis);}
  };
}
