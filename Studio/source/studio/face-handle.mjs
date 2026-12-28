import {element} from './svg-dom.mjs';
import {bindForms} from './blend-forms.mjs';

const vector=(m,x,y)=>new DOMPoint(x,y,0,0).matrixTransform(m);
const finite=m=>[m.a,m.b,m.c,m.d].every(Number.isFinite);

// Translation is linear at a fixed pose. Unit moves retain blend weights
// and all other keyforms before and after the one being corrected.
function offsetSpace(node,rig,pose,form,item){
  const [x,y]=item.value.move??[0,0];
  function sample(dx,dy){
    const keys=form.keys.map(k=>k===item?{...k,value:{...k.value,move:[x+dx,y+dy]}}:k);
    const forms=rig.forms.map(f=>f===form?{...form,keys}:f);
    const motion=bindForms({...rig,forms},form.target);
    return motion.reduce((m,read)=>new DOMMatrix(read(pose).matrix).multiply(m),new DOMMatrix());
  }
  const rest=sample(0,0),a=sample(1,0),b=sample(0,1);
  const axes=new DOMMatrix([a.e-rest.e,a.f-rest.f,b.e-rest.e,b.f-rest.f,0,0]);
  return DOMMatrix.fromMatrix(node.getScreenCTM()).multiply(rest.inverse()).multiply(axes).inverse();
}

export function faceHandle({get,svg,commit,warn,label='拖动此格五官'}){
  const dot=element('circle',{'aria-label':label,r:9,fill:'#00776d',stroke:'white','stroke-width':2,
    style:'pointer-events:all;touch-action:none;cursor:move'});
  const layer=document.getElementById('handles');
  let current,drag;
  function place(x,y){
    const point=new DOMPoint(x,y).matrixTransform(layer.getScreenCTM().inverse());
    dot.setAttribute('cx',point.x);dot.setAttribute('cy',point.y);
  }
  function escape(e){
    if(e.key==='Escape'&&drag){e.preventDefault();e.stopPropagation();end();}
  }
  function end(keep=false){
    if(!drag)return;
    const {node,start,id,style,priority}=drag;
    drag=null;
    document.removeEventListener('keydown',escape,true);
    if(dot.hasPointerCapture(id))dot.releasePointerCapture(id);
    if(style)node.style.setProperty('translate',style,priority);
    else node.style.removeProperty('translate');
    if(!keep){place(...start);fields(...current.move);}
  }
  function clear(){if(current){end();current=null;dot.remove();}}
  function show({form,item},rig,pose){
    clear();
    const node=svg().getElementById(form.target);
    if(!node?.getClientRects().length||node.closest('[data-model-surface]')||getComputedStyle(node).translate!=='none')
      throw Error('此部件请用数值或网格控制点修正');
    const anchor=new DOMPoint(...(form.pivot??[0,0])).matrixTransform(node.getScreenCTM());
    const local=offsetSpace(node,rig,pose,form,item),parent=node.parentElement.getScreenCTM().inverse();
    if(!finite(local)||!finite(parent))throw Error('当前格点被完全压制或缩放为零，无法拖动');
    current={node,anchor,local,parent,move:item.value.move??[0,0]};
    layer.append(dot);
    const {a,b}=layer.getScreenCTM(),unit=1/Math.hypot(a,b);
    dot.setAttribute('r',8*unit);dot.setAttribute('stroke-width',2*unit);
    place(anchor.x,anchor.y);
  }
  function fields(x,y){get('mx').value=x;get('my').value=y;}
  dot.onpointerdown=e=>{
    if(drag||e.button!==0||!current)return;
    e.preventDefault();e.stopPropagation();dot.setPointerCapture(e.pointerId);
    const {node,anchor}=current;
    document.addEventListener('keydown',escape,true);
    drag={node,id:e.pointerId,x:e.clientX,y:e.clientY,start:[anchor.x,anchor.y],
      style:node.style.getPropertyValue('translate'),priority:node.style.getPropertyPriority('translate')};
  };
  function move(e){
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    const p=vector(current.parent,dx,dy),q=vector(current.local,dx,dy);
    current.node.style.setProperty('translate',p.x+'px '+p.y+'px','important');
    fields(current.move[0]+q.x,current.move[1]+q.y);
    place(current.anchor.x+dx,current.anchor.y+dy);
    return Math.hypot(dx,dy)>0;
  }
  dot.onpointermove=e=>{if(drag?.id===e.pointerId)move(e);};
  dot.onlostpointercapture=dot.onpointercancel=e=>{if(drag?.id===e.pointerId)end();};
  dot.onpointerup=async e=>{
    if(drag?.id!==e.pointerId)return;
    const changed=move(e);
    end(changed);
    if(changed)try{await commit();}catch(error){clear();warn(error);}
  };
  return {show,clear};
}
