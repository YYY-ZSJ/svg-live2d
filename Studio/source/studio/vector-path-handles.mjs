import {at} from './geometry.mjs';
import {editPath,pathSegments,pointsOf,serializeSegments} from './path-data.mjs';
import {element} from './svg-dom.mjs';

const titles={end:'端点',c1:'起侧切线柄',c2:'末侧切线柄',q:'二次控制柄'};
const display=p=>p.map(n=>+n.toFixed(3)).join(', ');
export function mountPathHandles({view,nodes,panel,source,choose,commit,select,notify,outline}){
  const tangents=element('g'),ghost=element('path',{fill:'none',stroke:'#d8792a','stroke-width':2,'vector-effect':'non-scaling-stroke','pointer-events':'none'});
  view.insertBefore(tangents,nodes);view.append(ghost);
  const info=document.createElement('output');info.setAttribute('aria-label','源控制点坐标');panel.querySelector('[data-view]').after(info);
  let drag=null;
  const local=e=>{const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(view.getScreenCTM().inverse());return [p.x,p.y];};
  function coords(p,role){
    const m=source().matrix;
    info.textContent=titles[role]+' · 局部 ('+display(p)+')'+(m?' · 画布 ('+display(at(m,p))+')':'');
  }
  function render(s,i,r){
    tangents.replaceChildren();if(!s)return;
    for(const [role,from,to] of [['c1',s.from,s.c1],['c2',s.end,s.c2],['q',s.from,s.q]]){
      if(!to)continue;
      const points=role==='q'?[from,to,s.end]:[from,to];
      tangents.append(element('polyline',{points:points.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#538b9b','stroke-dasharray':'3 2','stroke-width':1,'vector-effect':'non-scaling-stroke','pointer-events':'none'}),
        element('rect',{x:to[0]-r,y:to[1]-r,width:2*r,height:2*r,fill:'#e3f1ef',stroke:'#2e7186','stroke-width':1.5,'vector-effect':'non-scaling-stroke','data-handle':role,'data-segment':i,'aria-label':titles[role]}));
    }
  }
  function reset(){
    const id=drag?.pointer;drag=null;ghost.removeAttribute('d');
    if(id!==undefined&&view.hasPointerCapture(id))view.releasePointerCapture(id);
  }
  view.addEventListener('pointerdown',e=>{
    const hit=e.target.closest('[data-node],[data-handle]'),s=source();
    if(!hit||e.button!==0||e.shiftKey||!s.d)return;
    const i=Number(hit.dataset.segment??hit.dataset.node),role=hit.dataset.handle??'end';
    const data=pointsOf(s.d).find(p=>p.segment===i&&p.role===role);if(!data)return;
    choose(i);
    drag={pointer:e.pointerId,id:s.id,d:s.d,revision:s.revision,index:i,role,origin:local(e),point:[data.x,data.y],client:[e.clientX,e.clientY],keyed:outline?.active()};
    if(drag.keyed)drag.segments=pathSegments(s.d);
    coords(drag.point,role);view.setPointerCapture(e.pointerId);e.preventDefault();
  });
  function moved(e){
    if(!drag||drag.pointer!==e.pointerId)return;
    const s=source();
    if(s.revision!==drag.revision||s.id!==drag.id||s.d!==drag.d){reset();notify('源路径已变化，请重新选择控制点');return;}
    if(!drag.edit&&Math.hypot(e.clientX-drag.client[0],e.clientY-drag.client[1])<2)return;
    const pos=local(e),p=drag.point.map((v,k)=>v+pos[k]-drag.origin[k]);
    drag.edit={op:'point',id:drag.id,segment:drag.index,role:drag.role,x:p[0],y:p[1]};
    if(drag.keyed){
      drag.segments[drag.index][drag.role]=p;
      ghost.setAttribute('d',serializeSegments(drag.segments,true));
    }else ghost.setAttribute('d',editPath(drag.d,drag.edit));
    coords(p,drag.role);
  }
  view.addEventListener('pointermove',moved);
  view.addEventListener('pointerup',async e=>{
    if(!drag||e.pointerId!==drag.pointer)return;
    try{
      moved(e);if(!drag)return;
      const {edit,revision,id,index,role,keyed}=drag;reset();
      if(edit&&keyed!==outline?.active())throw Error('轮廓键编辑状态变化，请重新拖动');
      if(edit&&!keyed)await commit(edit,revision);
      const s=source(),points=s.id===id?pointsOf(s.d):[],p=points.findIndex(v=>v.segment===index&&v.role===role);
      if(p>=0){
        await select(id,p);
        if(edit&&keyed)outline.move(edit,revision);
        const a=points[p];coords([a.x,a.y],role);
      }
    }catch(err){reset();notify(err.message);}
  });
  view.addEventListener('pointercancel',reset);view.addEventListener('lostpointercapture',reset);
  return {render,reset,coords};
}
