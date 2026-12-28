import {element} from './svg-dom.mjs';
import {alignBoneOverlay,boneStrokes,scenePoint,sceneScale} from './modeling-chain-view.mjs';
import {targetInRoot} from './modeling-chain.mjs';

export function ikStage(f,{model,svg,pause,observe,read,move,commit,cancel}){
  const overlay=element('svg',{'aria-label':'舞台骨架与 IK','role':'img'}),group=element('g'),skeleton=element('g');
  overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible';
  const gap=element('line',{'data-ik-residual':'',stroke:'#bd4438','stroke-dasharray':'4 2','stroke-width':2,'vector-effect':'non-scaling-stroke','pointer-events':'none'});
  const tip=element('circle',{'data-ik-tip':'',fill:'#fff',stroke:'#007d89','stroke-width':2,'vector-effect':'non-scaling-stroke','pointer-events':'none'});
  const goal=element('circle',{'data-ik-target':'',fill:'#fff',stroke:'#aa3262','stroke-width':3,'vector-effect':'non-scaling-stroke'});
  goal.style.cssText='cursor:grab;pointer-events:all;touch-action:none';
  group.append(skeleton,gap,tip,goal);overlay.append(group);const lines=boneStrokes(skeleton);
  let armed=false,drag=null;
  function arm(enabled){
    armed=enabled;f.pick.setAttribute('aria-pressed',String(enabled));
    overlay.style.pointerEvents=enabled?'all':'none';overlay.style.cursor=enabled?'crosshair':'';
  }
  function draw(report,c){
    if(!report?.modeling){overlay.remove();return;}
    const art=svg?.(),board=art?.parentElement?.parentElement;if(!board)return;
    if(overlay.parentElement!==board)board.append(overlay);
    overlay.setAttribute('viewBox',art.getAttribute('viewBox'));
    alignBoneOverlay(overlay,group,art);
    const r=report.modeling.ik?.[c.id],bones=model().rig.bones??[];
    lines(f.others.checked?bones:bones.filter(b=>c.bones.includes(b.id)),id=>report.modeling.bones[id],c.bones);
    const p=drag?.point??targetInRoot(model().rig,c,report),radius=sceneScale(art);
    const valid=p.every(Number.isFinite)&&c.bones.length;
    goal.style.display=valid?'':'none';
    if(valid){goal.setAttribute('cx',p[0]);goal.setAttribute('cy',p[1]);goal.setAttribute('r',7*radius);}
    const end=r?.final.tip;
    for(const e of [tip,gap])e.style.display=end?'':'none';
    if(end){
      const target=r.final.target;
      for(const [k,v] of Object.entries({x1:end[0],y1:end[1],x2:target[0],y2:target[1]}))gap.setAttribute(k,v);
      tip.setAttribute('cx',end[0]);tip.setAttribute('cy',end[1]);tip.setAttribute('r',4*radius);
    }
    const msg=r?'青色为受控骨与末端，红色虚线为最终残差 '+Number(r.final.error.toFixed(4)):'在舞台点选或拖动圆环设定目标';
    if(f.output.textContent!==msg)f.output.textContent=msg;
  }
  f.pick.onclick=()=>{pause?.();arm(!armed);draw(observe(),read());};
  overlay.onpointerdown=e=>{
    if(e.button!==0||(!armed&&e.target!==goal))return;
    e.preventDefault();e.stopPropagation();pause?.();
    drag={id:e.pointerId,revision:model().revision,point:scenePoint(svg(),e),report:observe(),
      pick:armed,start:[e.clientX,e.clientY],constraint:read()};
    overlay.setPointerCapture(e.pointerId);draw(drag.report,drag.constraint);
  };
  overlay.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    drag.point=scenePoint(svg(),e);move();
  };
  overlay.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    e.stopPropagation();const started=drag;drag=null;arm(false);
    if(!started.pick&&e.clientX===started.start[0]&&e.clientY===started.start[1]){cancel();return;}
    started.point=scenePoint(svg(),e);commit(started);
  };
  function stop(){drag=null;arm(false);cancel();}
  overlay.onpointercancel=stop;
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&(drag||armed)){e.preventDefault();stop();}
  },true);
  return {draw,get drag(){return drag;},hide(){drag=null;arm(false);overlay.remove();}};
}
