import {shotStart} from './scene-sequence.mjs';

// A key in the camera row is shot-local. A key in the actor row starts at the actor's in-point.
function track(film,{index,actor}){
  const shot=film.shots[index],base=shotStart(film,index);
  if(actor===null)return {keys:shot.camera,base,length:shot.frames};
  const clip=shot.actors[actor];
  return {keys:clip.keys,base:base+clip.start,length:clip.end-clip.start};
}

function retimeKey(film,key,target,copy){
  const {keys,base,length}=track(film,key),time=target-base;
  const i=keys.findIndex(([t])=>t===key.time);
  if(i<0)throw Error('原关键帧已改变');
  if(!Number.isInteger(time)||time<0||time>=length)throw Error('目标帧超出当前镜头或角色片段');
  if(keys.some(([t])=>t===time))throw Error('目标帧已有键，请移至空帧');
  const entry=copy?structuredClone(keys[i]):keys.splice(i,1)[0];
  entry[0]=time;
  keys.push(entry);keys.sort((a,b)=>a[0]-b[0]);
}

function focus(state,key,frame){
  state.tab=key.actor===null?'camera':'actor';
  if(key.actor!==null)state.actor=key.actor;
  state.focus=key.index;state.frame=frame;
}

export function placeKey(ctx,key,target,copy){
  ctx.edit(next=>{
    retimeKey(next,key,target,copy);
    focus(ctx.state,key,target);
  },(copy?'已复制到 ':'已移动到 ')+target+' 帧');
}

function nearest(points,x,y,touch){
  let selected,reach=touch?10:6;
  for(const point of points){
    const distance=Math.hypot(point.x-x,point.y-y);
    if(distance<=reach){reach=distance;selected=point;}
  }
  return selected;
}

export function keyDrag(host,view,context,notify){
  const guide=host.querySelector('#keyGuide');
  let active;
  function cancel(){
    if(!active)return false;
    active=null;guide.hidden=true;return true;
  }
  function begin(e,points){
    const rect=host.getBoundingClientRect();
    const key=nearest(points,e.clientX-rect.left,e.clientY-rect.top,e.pointerType==='touch');
    if(!key)return false;
    const {film,stop,state}=context();stop();
    active={film,key,frame:state.frame,x:e.clientX,copy:e.altKey,start:view.start,span:view.span,width:host.clientWidth};
    return true;
  }
  function move(e,target){
    const {x,key,copy}=active;
    const changed=Math.abs(e.clientX-x)>3&&target!==key.frame;
    guide.hidden=!changed;
    if(changed){
      guide.style.left=view.fraction(target)*100+'%';
      guide.classList.toggle('to-left',view.fraction(target)>.5);
      guide.textContent=(copy?'复制至 ':'移动至 ')+target+' f';
    }
    return changed;
  }
  function end(e,target){
    const {film,key,frame,copy,start,span,width}=active;
    const changed=move(e,target);cancel();
    const ctx=context();
    if(ctx.film!==film||ctx.state.frame!==frame||start!==view.start||span!==view.span||width!==host.clientWidth){
      notify('画面已变化，已取消拖键');return;
    }
    if(!changed){focus(ctx.state,key,key.frame);ctx.seek(key.frame,key.index);return;}
    placeKey(ctx,key,target,copy);
  }
  return {begin,move,end,cancel};
}
