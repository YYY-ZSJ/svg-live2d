import {brushSamples,captureEdit} from './modeling-edit-pointer.mjs';
import {warpArtwork} from './modeling-warp-material.mjs';
import {keepMarkerSize} from './stage-detail.mjs';
import {element} from './svg-dom.mjs';
import {regularCage} from './keyforms.mjs';
import {brushWarp} from './warp-edit.mjs';
import {warpCoverage} from './warp-coverage.mjs';

const currentPose=(d,key,pose)=>({...pose,...Object.fromEntries(d.axes.map((a,i)=>[a.parameter,key[i]]))});

export function mountWarpBrush(host,{model,key,mode,radius,strength,notify,dispatch,onSave,pause,observe,precision}){
  const section=document.createElement('div'),view=element('svg',{'aria-label':'连续修形画布',role:'img'});
  const tip=document.createElement('small'),status=document.createElement('output'),expand=document.createElement('button');
  tip.textContent='在局部控制格上拖画。推拉沿笔迹移动，膨胀可用负力度收缩。浅点表示材料采样，红点标出子格与网格超出的位置。';
  status.setAttribute('aria-label','变形格越界报告');expand.textContent='按越界点扩展父格';
  const focus=document.createElement('select');focus.setAttribute('aria-label','高亮越界部件和姿态');
  section.append(tip,view,status,focus,expand);host.append(section);
  const art=warpArtwork(section,view),fit=precision?.(art.stage,'修形大图');
  const lines=element('path',{fill:'none',stroke:'#439493','stroke-width':1.5,'vector-effect':'non-scaling-stroke'});
  const trail=element('polyline',{fill:'none',stroke:'#df8041','stroke-width':2,'vector-effect':'non-scaling-stroke'});
  const cursor=element('circle',{stroke:'#8d4f17',fill:'#ef9d4924','vector-effect':'non-scaling-stroke',visibility:'hidden'});
  let current,mesh,dots=[],stroke,coverage,points=[],pending=0;
  keepMarkerSize(view,()=>view);
  function paint(d,at){
    const value=d.keys.find(k=>k.at.join()===at.join())?.value;
    points=mesh.vertices.map(([x,y],i)=>{
      const [u,v]=value?.offsets?.[i]??[0,0],dot=dots[i];
      dot.setAttribute('cx',x+u);dot.setAttribute('cy',y+v);return [x+u,y+v];
    });
    art.paint(value?.offsets);
    const n=d.grid.cols+1;
    lines.setAttribute('d',points.map((p,i)=>'M'+p.join(',')+(i%n?'L'+points[i-1].join(','):'')+
      (i>=n?'M'+p.join(',')+'L'+points[i-n].join(','):'')).join(''));
  }
  function highlight(){
    const groups=new Map();
    focus.replaceChildren(new Option('显示全部越界点',''));
    for(const {point:[cx,cy],target,sample,values} of coverage.outside){
      const code=JSON.stringify([target,sample]);
      if(!groups.has(code)){
        const label=Object.entries(values).map(([id,value])=>id+'='+value).join(' · ')||'当前姿态';
        const group=element('g',{'data-warp-target':target});
        groups.set(code,group);view.append(group);focus.append(new Option(target+' · '+label,code));
      }
      groups.get(code).append(element('circle',{cx,cy,r:dots[0].getAttribute('r'),fill:'#c53932','data-marker':3,'data-warp-outside':''}));
    }
    focus.hidden=!groups.size;
    focus.onchange=()=>{
      for(const [code,g] of groups)g.setAttribute('visibility',!focus.value||code===focus.value?'visible':'hidden');
    };
  }
  function refresh(item){
    if(stroke)cancel();
    current=item;section.hidden=!item?.grid;
    if(section.hidden)return;
    try{
      const at=JSON.parse(key.value),m=model(),g=item.grid;
      mesh=regularCage(...g.bounds,g.cols,g.rows);
      coverage=warpCoverage(m,item,currentPose(item,at,observe?.()?.pose??m.pose));
      const [x,y,w,h]=g.bounds,pad=Math.max(w,h)*.2;
      let left=x-pad,top=y-pad,right=x+w+pad,bottom=y+h+pad;
      function include([u,v]){
        left=Math.min(left,u-pad);top=Math.min(top,v-pad);
        right=Math.max(right,u+pad);bottom=Math.max(bottom,v+pad);
      }
      for(const {point} of coverage.outside)include(point);
      const offsets=item.keys.find(k=>k.at.join()===at.join())?.value.offsets;
      offsets?.forEach(([du,dv],i)=>include([mesh.vertices[i][0]+du,mesh.vertices[i][1]+dv]));
      const width=right-left,height=bottom-top;
      const box=[left,top,width,height];fit?.(box,'修形 · '+item.id);
      view.setAttribute('viewBox',box.join(' '));view.replaceChildren();
      art.refresh(m,box,coverage.materials,g);
      const size=view.clientWidth?3*Math.max(width/view.clientWidth,height/view.clientHeight):Math.max(width,height)/90;
      for(const [cx,cy] of coverage.current)view.append(element('circle',{cx,cy,r:size*.6,'data-marker':1.5,fill:'#aabbbc'}));
      view.append(element('rect',{x,y,width:w,height:h,fill:'none',stroke:'#778c94','stroke-dasharray':'4 3','vector-effect':'non-scaling-stroke'}));
      dots=mesh.vertices.map((_,i)=>element('circle',{r:size,'data-marker':3,fill:'#17676a','data-warp-vertex':i}));
      view.append(art.flips,lines,...dots,trail,cursor);
      highlight();
      paint(item,at);
      const {left:l,right:r,top:t,bottom:b}=coverage.grow;
      status.textContent=coverage.count+' 个姿态，'+coverage.outside.length+' 个越界采样 · 建议左 '+l+' 右 '+r+' 上 '+t+' 下 '+b;
      expand.disabled=!coverage.outside.length;
    }catch(error){view.replaceChildren();art.refresh(null,null,[]);focus.hidden=true;status.textContent=error.message;expand.disabled=true;}
  }
  expand.onclick=async()=>{
    try{await dispatch({op:'deformer.grow',id:current.id,...coverage.grow});onSave(current.id);}
    catch(error){notify(error.message);}
  };
  function move(e){
    if(stroke&&e.pointerId!==stroke.pointerId)return;
    const samples=brushSamples(view,e),p=samples.at(-1).point,r=radius.valueAsNumber;
    if(!(r>0))return;
    cursor.setAttribute('cx',p[0]);cursor.setAttribute('cy',p[1]);cursor.setAttribute('r',r);cursor.setAttribute('visibility','visible');
    dots.forEach((dot,i)=>{
      const w=Math.min(1,Math.hypot(points[i][0]-p[0],points[i][1]-p[1])/r);
      dot.setAttribute('fill','hsl('+(24+158*w)+' 66% 40%)');
    });
    if(!stroke)return;
    for(const sample of samples)stroke.cmd.path.push(sample.point);
    if(!pending)pending=requestAnimationFrame(()=>{
      pending=0;if(!stroke)return;
      try{
        const {cmd}=stroke;
        trail.setAttribute('points',cmd.path.map(q=>q.join(',')).join(' '));
        paint(brushWarp(current,cmd),cmd.at);
      }catch(error){cancel();notify(error.message);}
    });
  }
  function cancel(){
    if(pending)cancelAnimationFrame(pending);pending=0;
    if(stroke){stroke.release();paint(current,stroke.cmd.at);}
    stroke=null;trail.removeAttribute('points');
  }
  view.onpointerdown=e=>{
    if(e.button!==0||stroke)return;
    try{
      const at=JSON.parse(key.value);
      if(!current.keys.some(k=>k.at.join()===at.join()))throw Error('请选择已有关键形');
      pause?.();e.preventDefault();
      stroke={pointerId:e.pointerId,release:captureEdit(view,e,cancel),cmd:{op:'deformer.brush',id:current.id,at,path:[],radius:radius.valueAsNumber,
        mode:mode.value,strength:strength.valueAsNumber,expectRevision:model().revision}};
      move(e);
    }catch(error){cancel();notify(error.message);}
  };
  view.onpointermove=move;
  view.onpointerleave=()=>cursor.setAttribute('visibility','hidden');
  view.onpointerup=async e=>{
    if(e.pointerId!==stroke?.pointerId)return;
    move(e);const {cmd}=stroke;cancel();
    try{
      if(brushWarp(current,cmd)===current)return;
      await dispatch(cmd);onSave(cmd.id);
    }catch(error){notify(error.message);}
  };
  key.addEventListener('change',()=>refresh(current));
  return refresh;
}
