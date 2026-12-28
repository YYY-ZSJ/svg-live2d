import {boundaries} from './bake-grid.mjs';
import {documentSession} from './model.mjs';
import {indexTree} from './document-read.mjs';
import {projectionTargets} from './drawing-layers.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {restoreSurfacePlan,surfaceTargets,orderSurfaces} from './surface-plan.mjs';
import {planSamples} from './mesh-motion-samples.mjs';

// Supply the worker's measured rows from static SVG coordinates. A missing
// transform must fail here instead of silently moving a seam into root space.
export function materialPlan(model,{inspect=false}={}){
  const {rig}=model,ids=surfaceTargets(rig,projectionTargets(rig));
  const {entries}=layoutGeometry(model,indexTree(model.source.svg),{ids:[...ids],includeHidden:true,measure:false});
  const rows=Array.from(ids,id=>{
    const item=entries.get(id);
    if(!item?.matrix||item.error)throw Error('无法量测材料变换 '+id+'。'+(item?.error??'请检查父组和样式'));
    return {id,root:item.matrix};
  });
  const plan=restoreSurfacePlan(rig,{rows}),byId=new Map(plan.records.map(r=>[r.id,r]));
  for(const r of plan.records){
    for(let p=entries.get(r.id).ancestor;p;p=p.ancestor){
      const parent=byId.get(p.id);
      if(!parent)continue;
      r.parent??=parent;
      if(parent.skin?.weights)r.ancestor??=parent;
      if(r.control&&parent.control)r.outerRecord??=parent;
    }
  }
  orderSurfaces(plan.records);
  if(inspect)plan.entries=entries;
  return plan;
}

export function materialSamples(model,selected,raw){
  return planSamples(model,materialPlan(model),selected,raw);
}

const maxSamples=513,cutPad=1e-6;
function tooMany(path,limit){
  const error=Error(path+' 预检超过 '+limit+' 个时刻，未自动降低帧率');
  error.at=path;error.hint='请用 '+path+'.from 和 to 分段，保留所需 fps';
  throw error;
}

export function weightTimes(model,{from=0,to=model.animation.duration,fps=30},path='weights',{hold=[],slots,includeDeform=true,limit=maxSamples}={}){
  if(!Number.isSafeInteger(limit)||limit<2)throw Error(path+' 的采样上限需要至少两个时刻');
  if(![from,to,fps].every(Number.isFinite)||from<0||to<=from||to>model.animation.duration||fps<=0||fps>240)
    throw Error(path+' 需要主轴内的 from、to 和 0 到 240 之间的 fps');
  const count=Math.ceil((to-from)*fps-1e-9);
  if(count>=limit)tooMany(path,limit);
  const ticks=new Set([from,to]),cuts=new Set();
  function add(time,cut=false){
    if(time<from||time>to)return;
    ticks.add(time);
    if(ticks.size>limit)tooMany(path,limit);
    if(cut)cuts.add(time);
  }
  for(const t of hold)add(t);
  // Keep support samples aligned to the hold even when its fades start earlier.
  const origin=hold[0]??from,first=Math.floor((from-origin)*fps),last=Math.ceil((to-origin)*fps-1e-9);
  for(let i=first+1;i<last;i++)add(origin+i/fps);
  boundaries(model,from,to,add,{includeDeform,slots});
  if(slots?.size)for(const slot of model.rig.slots){
    if(!slots.has(slot.id)||!slot.sequence)continue;
    const {mode,frames,index=0,fps:rate}=slot.sequence;
    const end=mode==='once'?Math.min(to*rate,frames.length-1-index):to*rate;
    const first=Math.ceil(from*rate);
    if(!Number.isSafeInteger(first)||end-first>=limit)tooMany(path,limit);
    for(let k=0;k<=end-first;k++)add((first+k)/rate,true);
  }
  for(const l of model.animation.layers??[])if(l.enabled&&l.weight){
    add(Math.min(l.end,l.start+(l.fadeIn??0)));
    add(Math.max(l.start,l.end-(l.fadeOut??0)));
  }
  const ordered=[...ticks].sort((a,b)=>a-b);
  for(const [i,t] of ordered.entries())if(cuts.has(t)){
    if(i)add(t-Math.min(cutPad,(t-ordered[i-1])/3));
    if(i+1<ordered.length)add(t+Math.min(cutPad,(ordered[i+1]-t)/3));
  }
  return [...ticks].sort((a,b)=>a-b);
}

export function nearestVertex(points,point){
  let best=Infinity,index;
  for(const [i,[x,y]] of points.entries()){
    const distance=Math.hypot(point[0]-x,point[1]-y);
    if(distance<best){best=distance;index=i;}
  }
  return {index,distance:best};
}

export function meshSkin(model,id){
  if(typeof id!=='string'||!id.trim())throw Error('请指定可编辑蒙皮或 SVG 部件名');
  const skins=model.rig.skins?.filter(s=>s.id===id||s.target===id)??[];
  if(skins.length===1&&!skins[0].mesh&&skins[0].weights)
    throw Object.assign(Error(id+' 仅有刚性绑定，不能直接局部涂权'),{hint:'可在首次 weights.stroke 中指定 grid:[列,行]，沿用原骨权重'});
  const candidates=skins.filter(s=>s.mesh);
  if(candidates.length!==1)throw Error('请指定唯一的可编辑蒙皮或 SVG 部件 '+id);
  return candidates[0];
}

export function trialModel(model,commands){
  if(!commands.length)return model;
  const base={...model,history:{cursor:0,entries:[]}};
  return documentSession(base).preview({op:'batch',commands}).model;
}
