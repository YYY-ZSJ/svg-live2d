import {at} from './geometry.mjs';
import {driverValue} from './skeleton.mjs';
import {element} from './svg-dom.mjs';
import {alignBoneOverlay,boneStrokes,scenePoint,sceneScale} from './modeling-chain-view.mjs';
import {targetFromRoot} from './modeling-chain.mjs';

function populate(el,options,value){
  el.replaceChildren(...options.map(([id,name])=>new Option(name??id,id)));
  if(options.some(([id])=>id===value))el.value=value;
}

export function mountIkEditor(host,{model,svg,dispatch,notify,observe,pause,onSaved}){
  const panel=document.createElement('details');panel.innerHTML=
    '<summary>在舞台上编辑 IK 目标</summary><label>IK 名称<input data-id></label><label>IK 起始骨<select data-first></select></label><label>IK 子骨<select data-second></select></label>'+
    '<label>IK 目标坐标系<select data-space></select></label><label>目标 X<input data-x type="number" step="any"></label><label>目标 Y<input data-y type="number" step="any"></label>'+
    '<label>弯曲方向<select data-bend><option value="1">正向</option><option value="-1">反向</option></select></label><label>约束混合<input data-mix type="number" min="0" max="1" step="any"></label>'+
    '<button data-pick aria-pressed="false">在舞台点选目标</button><button data-save>保存 IK 约束</button><output aria-label="舞台 IK 标记"></output>';
  host.append(panel);
  const field=n=>panel.querySelector('[data-'+n+']');
  const panelFields=['id','first','second','space','x','y','bend','mix','pick','save'];
  const f=Object.fromEntries(panelFields.map(k=>[k,field(k)])),status=panel.querySelector('output');
  const overlay=element('svg',{'aria-label':'舞台骨架与 IK','role':'img'}),group=element('g'),skeleton=element('g');
  overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible';
  const gap=element('line',{'data-ik-residual':'',stroke:'#bd4438','stroke-dasharray':'4 2','stroke-width':2,'vector-effect':'non-scaling-stroke','pointer-events':'none'});
  const tip=element('circle',{'data-ik-tip':'',fill:'#fff',stroke:'#007d89','stroke-width':2,'vector-effect':'non-scaling-stroke','pointer-events':'none'});
  const goal=element('circle',{'data-ik-target':'',fill:'#fff',stroke:'#aa3262','stroke-width':3,'vector-effect':'non-scaling-stroke'});
  goal.style.cssText='cursor:grab;pointer-events:all;touch-action:none';
  group.append(skeleton,gap,tip,goal);overlay.append(group);const lines=boneStrokes(skeleton);
  let active=null,lastModel=null,stamp='',kind='',armed=false,drag=null,previousSpace='';
  const visible=()=>!panel.hidden&&kind==='constraint'&&panel.open&&host.open;
  function arm(enabled){
    armed=enabled;f.pick.setAttribute('aria-pressed',String(enabled));
    overlay.style.pointerEvents=enabled?'all':'none';overlay.style.cursor=enabled?'crosshair':'';
  }
  function choices(preferredChild,preferredSpace){
    const bones=model().rig.bones??[],base=f.first.value,byId=new Map(bones.map(b=>[b.id,b]));
    populate(f.second,[['','单骨'],...bones.filter(b=>b.parent===base).map(b=>[b.id])],preferredChild);
    const legal=bones.filter(b=>{for(let x=b;x;x=byId.get(x.parent))if(x.id===base)return false;return true;});
    populate(f.space,[['','SVG 根坐标'],...legal.map(b=>[b.id])],preferredSpace);
    previousSpace=f.space.value;
  }
  function read(){
    const c={...(active??{}),id:f.id.value.trim(),type:'ik',bones:[f.first.value,f.second.value].filter(Boolean),
      target:[f.x.valueAsNumber,f.y.valueAsNumber],bend:Number(f.bend.value),mix:f.mix.valueAsNumber};
    if(f.space.value)c.targetBone=f.space.value;else delete c.targetBone;
    return c;
  }
  function worldPoint(c,report){
    const frame=c.targetBone?report.modeling?.bones?.[c.targetBone]:null;
    const p=frame?at(frame,c.target):c.target;
    return p.map((n,i)=>n+driverValue(c.drivers?.[i?'y':'x'],report.pose,model().rig.parameters));
  }
  function draw(report){
    if(!visible()||!report?.modeling){overlay.remove();return;}
    const art=svg?.(),board=art?.parentElement?.parentElement;if(!board)return;
    if(overlay.parentElement!==board)board.append(overlay);
    overlay.setAttribute('viewBox',art.getAttribute('viewBox'));
    alignBoneOverlay(overlay,group,art);
    const c=read(),r=report.modeling.ik?.[active?.id],bones=model().rig.bones??[];
    lines(bones,id=>report.modeling.bones[id],c.bones);
    const p=drag?.point??worldPoint(c,report),radius=sceneScale(art);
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
    if(status.textContent!==msg)status.textContent=msg;
  }
  function refresh(next,item,force=false){
    kind=next;active=item?.type==='ik'?item:null;panel.hidden=kind!=='constraint'||!!item&&!active;
    if(panel.hidden||!visible()){arm(false);drag=null;overlay.remove();return;}
    const m=model(),id=active?.id??'',key=m.revision+'/'+id;
    if(lastModel!==m||stamp!==key||force){
      if(drag)notify('工程已更新，请在最新姿态重选 IK 目标');
      lastModel=m;stamp=key;arm(false);drag=null;
      const bones=m.rig.bones??[],c=active??{},ids=new Set((m.rig.constraints??[]).map(row=>row.id));
      let number=1;while(ids.has('ik-'+number))number++;
      f.id.value=c.id??('ik-'+number);populate(f.first,bones.map(b=>[b.id]),c.bones?.[0]??f.first.value);
      choices(c.bones?.[1]??'',c.targetBone??'');const p=c.target??(c.targetBone?[0,0]:[m.view[0]+m.view[2]/2,m.view[1]+m.view[3]/2]);
      [f.x.value,f.y.value]=p;f.mix.value=c.mix??1;f.bend.value=c.bend??1;
      f.pick.disabled=f.save.disabled=!bones.length;
    }
    draw(observe());
  }
  async function save(c,revision){
    await dispatch({op:'constraint.set',value:c,expectRevision:revision});onSaved(c.id);
  }
  f.save.onclick=async()=>{try{await save(read(),model().revision);}catch(e){notify(e.message);}};
  f.first.onchange=()=>{choices(f.second.value,f.space.value);draw(observe());};
  f.second.onchange=()=>draw(observe());
  f.space.onfocus=()=>{previousSpace=f.space.value;};
  f.space.onchange=()=>{
    const c=read(),report=observe(),old={...c,targetBone:previousSpace||undefined};
    [f.x.value,f.y.value]=targetFromRoot(model().rig,c,worldPoint(old,report),report);
    previousSpace=f.space.value;draw(report);
  };
  for(const input of [f.x,f.y])input.oninput=()=>draw(observe());
  f.pick.onclick=()=>{pause?.();arm(!armed);draw(observe());};
  overlay.onpointerdown=e=>{
    if(e.button!==0||(!armed&&e.target!==goal))return;
    e.preventDefault();e.stopPropagation();pause?.();
    const p=scenePoint(svg(),e);drag={id:e.pointerId,revision:model().revision,point:p,report:observe(),pick:armed,start:[e.clientX,e.clientY]};
    overlay.setPointerCapture(e.pointerId);draw(drag.report);
  };
  overlay.onpointermove=e=>{if(drag?.id===e.pointerId){drag.point=scenePoint(svg(),e);draw(drag.report);}};
  overlay.onpointerup=async e=>{
    if(drag?.id!==e.pointerId)return;e.stopPropagation();const started=drag;drag=null;arm(false);
    if(!started.pick&&e.clientX===started.start[0]&&e.clientY===started.start[1]){draw(observe());return;}
    try{const c=read();c.target=targetFromRoot(model().rig,c,scenePoint(svg(),e),started.report);await save(c,started.revision);}
    catch(error){notify(error.message);}draw(observe());
  };
  overlay.onpointercancel=()=>{drag=null;arm(false);draw(observe());};
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&(drag||armed)){e.preventDefault();drag=null;arm(false);draw(observe());}
  },true);
  panel.querySelector('summary').onclick=e=>{e.preventDefault();panel.open=!panel.open;refresh(kind,active);};
  panel.ontoggle=()=>refresh(kind,active);
  host.addEventListener('toggle',e=>{if(e.target===host)refresh(kind,active);});
  return {refresh,observe:draw};
}
