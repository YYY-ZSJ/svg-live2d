import {element} from './svg-dom.mjs';
import {cageBounds} from './skin-extend.mjs';
import {signedArea} from './keyforms.mjs';

function picture(view,face,box,label,marker){
  const svg=element('svg',{role:'img','aria-label':label,viewBox:box.join(' '),width:'100%',height:106});
  const {from,to,triangles}=view;
  const path=(points,t)=>'M'+points[t[0]]+'L'+points[t[1]]+' '+points[t[2]]+'Z';
  const mesh=(points,color,faces=triangles)=>element('path',{d:faces.map(t=>path(points,t)).join(''),
    'vector-effect':'non-scaling-stroke',fill:'none',stroke:color,'stroke-width':.8});
  const folds=view.folds??triangles.filter(t=>signedArea(t.map(i=>to[i]))<=0);
  svg.append(mesh(from,'#c1cdda',view.oldTriangles),mesh(to,'#147774'),
    element('path',{fill:'#d8334a',opacity:.75,'fill-rule':'nonzero',d:folds.map(t=>path(to,t)).join('')}),
    element('path',{d:path(to,triangles[face]),fill:'#f4a826',stroke:'#903f15','stroke-width':1,'vector-effect':'non-scaling-stroke'}));
  if(marker){
    const dot=(p,fill)=>element('circle',{cx:p[0],cy:p[1],r:Math.max(box[2],box[3])*.014,fill});
    svg.append(element('path',{d:'M'+marker.from+'L'+marker.to,stroke:'#be2750','stroke-width':2,'vector-effect':'non-scaling-stroke'}),
      dot(marker.from,'#43536e'),dot(marker.to,'#be2750'));
  }
  const cell=document.createElement('div');cell.style.minWidth='0';
  cell.append(svg,label);return cell;
}

export function showStrokeComparison(host,{raw,verified}){
  if(!raw.view)return;
  const all=[...raw.view.from,...raw.view.to,...(verified?.view?.to??[])];
  const [x,y,w,h]=cageBounds(all),pad=Math.max(w,h)*.035;
  const box=[x-pad,y-pad,w+2*pad,h+2*pad];
  const row=document.createElement('div');
  row.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(94px,1fr));text-align:center;gap:4px';
  row.append(picture(raw.view,raw.worst.face,box,'原笔迹'));
  if(verified?.view)row.append(picture(verified.view,raw.worst.face,box,'建议笔迹'));
  host.append(row,'灰线为原网格，红色为翻面，橙色为限制本笔的面。');
}

export function showRetopology(host,{surfaces,frames,fps},jump){
  host.replaceChildren('主轴 '+fps+' fps，含关键与片段边界，共 '+frames+' 个时刻。灰线为原网格，绿线为新网格，深灰点到红点为最大偏差。');
  for(const r of surfaces){
    const {peak,view}=r;
    const pct=area=>(100*Math.max(0,1-r.shared/area)).toFixed(3)+'%';
    const summary=document.createElement('div');
    const notes=[r.id+'　翻面累计 '+r.original+' → '+r.folded,
      '未覆盖旧材料 '+pct(r.oldArea)+'，新增区域 '+pct(r.newArea)];
    if(r.edgeOn)notes.push('跳过侧向压平 '+r.edgeOn+' 帧');
    if(r.hidden)notes.push('含隐藏状态 '+r.hidden+' 帧');
    if(r.nested)notes.push('父网格非仿射，位置在父网格变形前比较');
    if(!peak)notes.push('没有可比较的共同材料姿态');
    summary.textContent=notes.join('\n');host.append(summary);
    if(!peak)continue;
    const [x,y,w,h]=cageBounds([...view.from,...view.to]),pad=Math.max(w,h,1)*.08;
    const pos=peak.rest.map(n=>n.toFixed(2)).join(', ');
    const label='最大位移偏差 '+peak.distance.toFixed(4)+' 源单位，材料点 ('+pos+')，原面 '+peak.oldFace+' → 新面 '+peak.newFace;
    host.append(picture(view,peak.newFace,[x-pad,y-pad,w+2*pad,h+2*pad],label,peak));
    for(const [title,time] of [['查看最大偏差',peak.time],['查看首次翻面',r.firstFold]]){
      if(time==null)continue;
      const button=document.createElement('button');
      button.textContent=title+' '+time.toFixed(4)+' 秒';button.onclick=()=>jump(time);host.append(button);
    }
  }
}
