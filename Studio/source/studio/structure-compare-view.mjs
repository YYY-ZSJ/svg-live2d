import {element} from './svg-dom.mjs';
import {mountDrawing} from './runtime.mjs';
import {documentSession} from './model.mjs';
import {bindingProposal} from './structure-commands.mjs';
import {at} from './geometry.mjs';

export function reviewFrame(view,report,padding=.28){
  const b=report.bounds;
  if(!b)return view;
  const coords=[[b[0],b[1]],[b[2],b[3]],...report.candidates.flatMap(c=>c.displayAxis?[c.displayAxis.root,c.displayAxis.tip]:[])];
  const xs=coords.map(p=>p[0]),ys=coords.map(p=>p[1]);
  const lo=Math.min(...xs),top=Math.min(...ys),w=Math.max(...xs)-lo,h=Math.max(...ys)-top;
  const edge=Math.max(w,h,Math.min(view[2],view[3])*.02),pad=edge*padding;
  return [lo-pad,top-pad,w+2*pad,h+2*pad];
}

export function highlight(svg,targets){
  const restore=[];
  let id='review-visible-fill';while(svg.getElementById(id))id+='-';
  const defs=element('defs'),filter=element('filter',{id,'color-interpolation-filters':'sRGB'});
  filter.append(element('feColorMatrix',{type:'matrix',values:'.35 0 0 0 .60  0 .35 0 0 .35  0 0 .35 0 .02  0 0 0 1 0'}));defs.append(filter);svg.prepend(defs);
  const chosen=new Set(targets.map(t=>svg.getElementById(t)).filter(Boolean));
  for(const n of chosen){
    let ancestor=n.parentElement;while(ancestor&&!chosen.has(ancestor))ancestor=ancestor.parentElement;
    if(ancestor)continue;
    const prior=getComputedStyle(n).filter,value=n.style.filter,priority=n.style.getPropertyPriority('filter');
    restore.push(()=>n.style.setProperty('filter',value,priority));
    n.style.setProperty('filter',(prior&&prior!=='none'?prior+' ':'')+'url(#'+id+')','important');
  }
  return ()=>{for(const reset of restore)reset();defs.remove();};
}

function axes(svg,candidate,connections,units){
  const g=element('g',{'pointer-events':'none','data-review-overlay':'',fill:'none','stroke-width':units});
  for(const c of connections){
    if(c.cubic?.length===4)g.append(element('path',{d:'M'+c.cubic[0].join(' ')+'C'+c.cubic.slice(1).map(p=>p.join(' ')).join(' '),
      stroke:'#7e538d','stroke-dasharray':[units*2,units*2].join(' ')}));
  }
  const a=candidate.displayAxis;
  if(a){
    g.append(element('line',{x1:a.root[0],y1:a.root[1],x2:a.tip[0],y2:a.tip[1],stroke:'#284a62','stroke-dasharray':[units*2,units*2].join(' ')}),
      element('circle',{cx:a.root[0],cy:a.root[1],r:units*2.5,fill:'#fff',stroke:'#284a62','data-review-root':''}));
  }
  const motion=element('line',{stroke:'#087987',display:'none','data-review-motion':''});g.append(motion);svg.append(g);
  return (matrix,length)=>{
    if(!matrix||!length)return;
    const a=at(matrix,[0,0]),b=at(matrix,[length,0]);motion.removeAttribute('display');
    for(const [k,v] of Object.entries({x1:a[0],y1:a[1],x2:b[0],y2:b[1]}))motion.setAttribute(k,v);
  };
}

// Each side uses a temporary ordinary document and the production renderer. The live
// source, history and user-confirmation state are only written by an explicit commit.
export function mountReviewView(host,model,part,candidate,command,{parameter,control,tint,frame}){
  let m=model,edits=[],failure='';
  if(command&&candidate.value.kind!=='unknown'&&candidate.value.kind!=='background'){
    try{
      const draft=documentSession(structuredClone(model));draft.dispatch(command);
      const bind={op:'structure.bind',id:part.id,parameter,control},changes=bindingProposal(draft.model,bind);
      draft.dispatch({op:'batch',commands:changes});m=draft.model;
      edits=changes.map(c=>c.op+' '+(c.id??c.value?.id));
    }catch(e){failure=e.message;}
  }else failure=command?'此归属无可动绑定。':'候选依据已过期，需要重新核对。';
  const {svg,draw}=mountDrawing(host,m);svg.setAttribute('viewBox',frame.join(' '));svg.setAttribute('aria-label','候选局部姿态');
  if(tint)highlight(svg,part.visible.targets);
  const overlay=axes(svg,candidate,part.connections,Math.max(frame[2],frame[3])*.009);
  const neutral=Object.fromEntries(Object.entries(m.rig.parameters).map(([id,p])=>[id,p.default??Math.max(p.min,Math.min(0,p.max))]));
  const boneId='auto/'+part.id,bone=m.rig.bones?.find(b=>b.id===boneId);
  function sample(value){
    const report=draw(!failure?{...neutral,[parameter]:value}:neutral);
    if(!failure&&control==='rigid')overlay(report.modeling.bones[boneId],bone?.length);
  }
  return {sample,edits,failure};
}
