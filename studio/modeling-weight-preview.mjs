import {element} from './svg-dom.mjs';
import {lockedAt,normalizedWeights,vertexWeights} from './skin-weights.mjs';
import {weightFootprint} from './weight-footprint.mjs';
import {brushEdit,brushTargets} from './weight-stroke.mjs';

const share=(skin,i,bone)=>normalizedWeights(vertexWeights(skin,i))[bone]??0;
const weightColor=w=>'rgb('+Math.round(30+225*w)+' '+Math.round(116+56*w)+' '+Math.round(168-124*w)+')';
const percent=w=>+(w*100).toFixed(1)+'%';

export function weightMarkers(root,overlay,skin,bone){
  const dots=overlay.querySelectorAll('circle[data-handle]');
  function paint(dot,i,w,locked){
    dot.setAttribute('fill',weightColor(w));
    dot.setAttribute('stroke',locked?'#462234':'#fff');
    if(locked)dot.setAttribute('stroke-dasharray','2 1');else dot.removeAttribute('stroke-dasharray');
    dot.setAttribute('aria-label','顶点 '+i+' · '+bone+' '+percent(w)+(locked?' · 已锁':''));
  }
  const restore=i=>paint(dots[i],i,share(skin,i,bone),lockedAt(skin,bone,i));
  const reset=()=>dots.forEach((_,i)=>restore(i));
  reset();
  const info=document.createElement('output');
  info.style.cssText='position:absolute;bottom:6px;left:6px;max-width:calc(100% - 12px);pointer-events:none;background:#142f40ed;color:white;border-radius:5px;padding:5px 7px;font:12px/1.4 sans-serif';
  info.setAttribute('aria-label','笔下权重');info.hidden=true;root.parentNode.append(info);
  const circles=element('path',{fill:'none','stroke-width':2,'stroke-linecap':'round','vector-effect':'non-scaling-stroke'});
  const changed=circles.cloneNode(),held=circles.cloneNode();
  changed.setAttribute('stroke','#ff9923');held.setAttribute('stroke','#ad3277');
  return {changed,held,restore,paint(i,w,locked){paint(dots[i],i,w,locked);},
    report(text){info.textContent=text;info.hidden=false;},
    reset(){reset();info.hidden=true;changed.removeAttribute('d');held.removeAttribute('d');}};
}

export function weightPreview(model,cmd,ids,markers){
  const {bone}=cmd,locking=cmd.op==='skin.lock';
  const sources=brushTargets(model,cmd,ids).map(({skin,points,pins})=>({skin,points,pins,area:weightFootprint(points,cmd)}));
  let painted;
  function sample(point,force){
    for(const {area} of sources)area.add(point,force);
  }
  function draw(){
    const changed=[],held=[];
    const current=cmd.pressures?new Set():null;
    let value='',protectedCount=0;
    for(const {skin,points,pins,area} of sources){
      const hits=area.hits(),edit=brushEdit(skin,cmd,hits,pins),locks=new Set(edit?.vertices);
      for(const [i] of hits){
        const locked=lockedAt(skin,bone,i),before=share(skin,i,bone),after=share(edit?.value??skin,i,bone);
        const target=locking&&locks.has(i)?cmd.locked:locked;
        if(skin===sources[0].skin){markers.paint(i,after,target);current?.add(i);}
        if(before!==after||target!==locked){
          changed.push(points[i]);
          if(!value&&!locking)value=' · '+skin.id+' #'+i+' '+percent(before)+' → '+percent(after);
        }else if(locked&&!locking)held.push(points[i]);
        else if(pins?.has(i)){held.push(points[i]);protectedCount++;}
      }
    }
    // A nearer zero-pressure sample can remove an earlier hit.
    if(painted)for(const i of painted)if(!current.has(i))markers.restore(i);
    painted=current;
    const path=points=>points.map(p=>'M'+p+'h.001').join('');
    markers.changed.setAttribute('d',path(changed));markers.held.setAttribute('d',path(held));
    markers.report(sources.length+' 张网格 · 改动 '+changed.length+' 点 · 锁定 '+(held.length-protectedCount)+' 点'+(protectedCount?' · 固定边 '+protectedCount+' 点':'')+value);
  }
  return {sample,draw};
}
