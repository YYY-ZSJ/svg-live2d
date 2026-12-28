import {element} from './svg-dom.mjs';
import {alignBoneOverlay,scenePoint,sceneScale} from './modeling-chain-view.mjs';
import {isHandle} from './guide-cubic.mjs';
import {guidePath} from './skeleton-path.mjs';
import {guideKey} from './guide-edit.mjs';

export function mountGuideOverlay(panel,{model,svg,observe,pause,seek,exportPose,dispatch,notify},pick){
  const field=document.createElement('label'),toggle=document.createElement('input');
  toggle.type='checkbox';field.append(toggle,'舞台拖点写入当前路径帧');panel.append(field);
  const layer=element('svg',{'aria-label':'路径变形舞台'}),group=element('g');layer.append(group);
  layer.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible';
  const host=panel.parentElement;
  let rule,drag;
  function draw(report){
    const art=svg(),board=art?.closest('#board');
    const points=report?.modeling?.paths?.[rule?.id]?.points;
    if(!board||!points||!toggle.checked||!panel.open||panel.hidden||!host.open){
      layer.remove();drag=null;return;
    }
    if(layer.parentElement!==board)board.append(layer);
    layer.setAttribute('viewBox',art.getAttribute('viewBox'));
    alignBoneOverlay(layer,group,art);
    const scale=sceneScale(art),p=points.slice(),curve=rule.guide.curve==='cubic';
    if(drag)p[drag.i]=drag.point;
    const line=element('path',{d:guidePath(rule.guide,p),stroke:'#08bea6','stroke-width':2*scale,fill:'none'});
    group.replaceChildren(line);
    if(curve)for(let i=rule.guide.endHandles?1:0;i<p.length;i+=3){
      const d=[p[i-1],p[i+1]].filter(Boolean).map(q=>'M'+p[i]+'L'+q).join('');
      group.append(element('path',{d,stroke:'#df7c21','stroke-width':scale}));
    }
    p.forEach(([cx,cy],i)=>{
      const handle=isHandle(rule.guide,i);
      group.append(element('circle',{'data-guide-point':i,cx,cy,r:(handle?5:6)*scale,stroke:'#fff','stroke-width':1.5*scale,
        style:'pointer-events:all;cursor:move;touch-action:none',fill:handle?'#cd651d':'#01778c'}));
    });
  }
  function refresh(){draw(observe());}
  function cancel(){drag=null;refresh();}
  layer.onpointerdown=e=>{
    if(e.button!==0||drag||e.target.dataset.guidePoint==null)return;
    e.preventDefault();e.stopPropagation();pause();
    const time=exportPose().time,i=Number(e.target.dataset.guidePoint);
    pick(i);seek(time);
    const report=observe().modeling,point=report.paths[rule.id].points[i];
    drag={i,revision:model().revision,id:e.pointerId,time,start:scenePoint(svg(),e),point,origin:point,report};
    layer.setPointerCapture(e.pointerId);
  };
  const shift=e=>{
    const p=scenePoint(svg(),e);
    return p.map((v,i)=>v-drag.start[i]);
  };
  layer.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const d=shift(e);drag.point=drag.origin.map((v,i)=>v+d[i]);refresh();
  };
  layer.onpointerup=async e=>{
    if(drag?.id!==e.pointerId)return;
    const d=shift(e),{revision,i,report,time}=drag;drag=null;
    if(!Math.hypot(...d))return refresh();
    try{
      const cmd=guideKey(model(),rule,report,time,i,d);
      await dispatch({...cmd,expectRevision:revision});
    }catch(e){notify(e.message);}
    refresh();
  };
  layer.onpointercancel=cancel;
  document.addEventListener('keydown',e=>{if(drag&&e.key==='Escape'){e.preventDefault();cancel();}},true);
  toggle.onchange=refresh;host.addEventListener('toggle',refresh);panel.addEventListener('toggle',refresh);
  return {draw,select(c){
    rule=c;field.hidden=!c?.guide;
    if(!c?.guide)toggle.checked=false;
    cancel();
  }};
}
