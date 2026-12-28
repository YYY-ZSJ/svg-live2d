import {element} from './svg-dom.mjs';
import {attachmentQueries} from './runtime-queries.mjs';
import {alignBoneOverlay,sceneScale} from './modeling-chain-view.mjs';

function mark(group,id,a,k){
  const clip=a.kind==='clip',color=clip?(a.inverse?'#f75c4d':'#678cff'):'#0fada8';
  const p=a.point??a.points[0];
  if(a.point){
    const angle=a.angle*Math.PI/180;
    group.append(element('circle',{cx:p[0],cy:p[1],r:3*k,fill:color}),
      element('line',{x1:p[0],y1:p[1],x2:p[0]+24*k*Math.cos(angle),y2:p[1]+24*k*Math.sin(angle),stroke:color,'stroke-width':2*k}));
  }else{
    const shape=element('polygon',{points:a.points.join(' '),fill:color,'fill-opacity':clip?0:.14,
      stroke:color,'stroke-width':2*k,'fill-rule':'evenodd'});
    if(clip)shape.setAttribute('stroke-dasharray',[5*k,4*k].join(' '));
    group.append(shape);
  }
  const name=element('text',{x:p[0]+5*k,y:p[1]+(clip?15:-6)*k,'font-size':12*k,'font-weight':700,
    fill:color,stroke:'#fff','stroke-width':3*k,'paint-order':'stroke'});
  name.textContent=id;group.append(name);
}

export function attachmentOverlay(host,panel,{svg,observe}){
  const toggle=document.createElement('input'),label=document.createElement('label'),status=document.createElement('output');
  toggle.type='checkbox';label.append(toggle,'显示碰撞框、挂点与裁剪边界');
  status.setAttribute('aria-label','舞台命中与裁剪');panel.append(label,status);
  const layer=element('svg',{'aria-label':'舞台附件调试'}),group=element('g');layer.append(group);
  layer.style.cssText='position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none';
  const queries=attachmentQueries(()=>({svg:svg(),attachments:observe().modeling.attachments}));
  function check(event){
    const p=[event.clientX,event.clientY],hits=queries.hitTest(p);
    const checks=[];
    for(const [id,a] of Object.entries(observe().modeling.attachments)){
      if(!a.active||a.kind!=='clip')continue;
      const value=queries.clipTest(id,p);
      checks.push(id+' '+(value===null?'SVG 资源':value?'保留':'裁去'));
    }
    status.textContent='命中 '+(hits.join('、')||'无')+'　'+checks.join(' · ');
  }
  function show(report){
    const art=svg(),board=art?.closest('#board');
    if(panel.hidden||!toggle.checked||!host.open||!board||!report?.modeling){
      layer.parentElement?.removeEventListener('pointermove',check);layer.remove();status.textContent='';return;
    }
    if(layer.parentElement!==board){board.append(layer);board.addEventListener('pointermove',check);}
    layer.setAttribute('viewBox',art.getAttribute('viewBox'));alignBoneOverlay(layer,group,art);group.replaceChildren();
    const scale=sceneScale(art);
    for(const [id,a] of Object.entries(report.modeling.attachments)){
      if(a.active&&(a.point||a.points))mark(group,id,a,scale);
    }
  }
  toggle.onchange=()=>show(observe());host.addEventListener('toggle',toggle.onchange);
  return show;
}
