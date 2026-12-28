import {at,invert} from './geometry.mjs';
import {transformAt} from './scene-model.mjs';
import {writeKey} from './scene-edit.mjs';

export function stageDrag(frame,get,redraw,run){
  let drag;
  function origin(){
    const {state,at:where,stop,view}=get();stop();
    if(!['actor','camera'].includes(state.tab))return;
    const camera=state.tab==='camera',a=where.shot.actors[state.actor];
    if(!camera&&(!a||where.local<a.start||where.local>=a.end))return;
    const t=where.local-(camera?0:a.start),keys=camera?where.shot.camera:a.keys;
    return {camera,t,world:invert(view),value:transformAt(keys,t),curve:keys.find(k=>k[0]===t)?.[2]};
  }
  function apply(info,value,preview){
    const {state,edit}=get();
    if(preview)return redraw(info.camera?{camera:value}:{actor:state.actor,value});
    edit((f,s)=>{
      const keys=info.camera?s.camera:s.actors[state.actor].keys;
      writeKey(keys,info.t,value,info.curve);
    },'已写入变换键');
  }
  frame.onpointerdown=run(e=>{
    if(e.button!==0||!e.isPrimary||drag)return;
    const info=origin();if(!info)return;
    frame.setPointerCapture(e.pointerId);
    const {film,state,at}=get();
    drag={info,id:e.pointerId,x:e.clientX,y:e.clientY,film,frame:state.frame,index:at.index,actor:state.actor,tab:state.tab};
  });
  function move(e){
    const {info,x,y}=drag,v=info.value,k=get().film.width/frame.getBoundingClientRect().width;
    const [a,b]=at(info.world,[0,0]),[u,w]=at(info.world,[(e.clientX-x)*k,(e.clientY-y)*k]);
    const sign=info.camera?-1:1;
    return {x:v.x+(u-a)*sign,y:v.y+(w-b)*sign};
  }
  function cancel(e){
    if(drag?.id!==e.pointerId)return;
    drag=null;redraw();
  }
  function current(e){
    if(drag?.id!==e.pointerId)return false;
    const {film,state,at}=get();
    if(film===drag.film&&state.frame===drag.frame&&at.index===drag.index&&state.actor===drag.actor&&state.tab===drag.tab)return true;
    cancel(e);return false;
  }
  frame.onpointermove=run(e=>{if(current(e))apply(drag.info,move(e),true);});
  frame.onpointerup=run(e=>{
    if(!current(e))return;
    const value=move(e),{info}=drag;drag=null;
    if(Math.hypot(value.x-info.value.x,value.y-info.value.y)>.001)apply(info,value,false);
    else redraw();
  });
  frame.onlostpointercapture=frame.onpointercancel=cancel;
  frame.onwheel=run(e=>{
    e.preventDefault();
    if(drag)return;
    const info=origin();if(info)apply(info,{scale:info.value.scale*(e.deltaY>0?1/1.08:1.08)},false);
  });
}
