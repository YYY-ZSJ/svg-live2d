import {at,invert} from './geometry.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {supportReference} from './audit-support.mjs';

const nonnegative=n=>Number.isFinite(n)&&n>=0;
export const probePoint=p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1]);

function invalid(at,message){
  throw Object.assign(Error(at+' '+message),{at});
}

// Keep saved contacts in local material space, even when the input was read on the original artwork.
function sourceEntries(list,index,model){
  const ids=new Set();
  for(const c of list)for(const p of [c?.a,c?.b])
    if(p?.space==='svg'&&index.has(p.target))ids.add(p.target);
  if(ids.size)return layoutGeometry(model,index,{ids,measure:false,includeHidden:true}).entries;
}

function sourceProbe(p,where,item){
  if(!item?.matrix||item.error)invalid(where,'无法确定 '+p.target+' 的原画变换。'+(item?.error??'请检查父组、样式和视口'));
  if(item.node[0]==='svg')invalid(where,'独立 SVG 视口请用局部点');
  let from;
  try{from=invert(item.matrix);}catch(e){invalid(where,e.message);}
  return (point,row)=>{
    const local=at(from,point);
    if(!probePoint(local))invalid(row,'反算的局部点不是有限坐标');
    return {target:p.target,point:local};
  };
}

function probeFor(p,where,index,bones,entries,group){
  if(!p||Array.isArray(p)||typeof p!=='object')invalid(where,'接触端需要源 SVG 点、骨局部点或原图坐标');
  const count=Object.keys(p).length;
  if(count===1&&(group?p.world===true:probePoint(p.world)))return point=>({world:point});
  const keys=group?1:2;
  if(!group&&!probePoint(p.point))invalid(where,'接触端需要 point 坐标');
  if(count===keys&&bones.has(p.bone))return point=>({bone:p.bone,point});
  if(index.has(p.target)&&count===keys+Number(Object.hasOwn(p,'space'))){
    if(p.space===undefined||p.space==='local')return point=>({target:p.target,point});
    if(p.space==='svg')return sourceProbe(p,where,entries.get(p.target));
  }
  invalid(where,'接触端需要已有 target、bone 或固定 world。仅 target 可选 space 为 local 或 svg');
}

function expandGroup(c,at,probeA,probeB,add){
  const {id,points,tolerance}=c;
  if(!Array.isArray(points)||!points.length)invalid(at+'.points','接触组需要非空坐标列表');
  const width=points[0]?.length;
  for(const [i,p] of points.entries()){
    const row=at+'.points['+i+']';
    if(!Array.isArray(p)||p.length!==width||![2,4].includes(width)||![...p].every(Number.isFinite))
      invalid(row,'每行需同为 [x,y] 或 [ax,ay,bx,by]，坐标须是有限数值');
    add({id:id+i,a:probeA(p.slice(0,2),row),b:probeB(p.slice(-2),row),...tolerance!==undefined&&{tolerance}},row);
  }
}

// Expand only at the audit boundary. Saved issues keep the same point IDs and local sources.
export function contactPlan(audit,index,model){
  const tolerance=audit?.tolerance??.25,list=audit?.contacts??[];
  if(!nonnegative(tolerance)||!Array.isArray(list))invalid('audit','运动检查需要非负 SVG 长度容差和接触列表');
  const entries=sourceEntries(list,index,model);
  const names=new Set(),bones=new Set((model.rig.bones??[]).map(b=>b.id)),contacts=[];
  function reserve(id,at){
    if(typeof id!=='string'||!id.trim())invalid(at,'接触名不能为空');
    if(names.has(id))invalid(at,'接触名重复 '+id);
    names.add(id);
  }
  for(const [i,c] of list.entries()){
    const at='audit.contacts['+i+']';
    reserve(c?.id,at+'.id');
    const extra=Object.keys(c).find(k=>!['a','b','id','points','tolerance'].includes(k));
    if(extra!==undefined)invalid(at+'.'+extra,'未识别的接触字段');
    if(!nonnegative(c.tolerance??tolerance))invalid(at+'.tolerance','接触容差无效');
    const group=Object.hasOwn(c,'points');
    const probeA=probeFor(c.a,at+'.a',index,bones,entries,group);
    const support=supportReference(c.b,at+'.b',model.animation?.duration);
    if(support&&c.points?.[0]?.length===4)invalid(at+'.points','边界或站定只需每行一个 [x,y] 点');
    const probeB=support?()=>support:probeFor(c.b,at+'.b',index,bones,entries,group);
    if(group)expandGroup(c,at,probeA,probeB,(entry,row)=>{reserve(entry.id,row);contacts.push(entry);});
    else contacts.push({...c,a:probeA(c.a.world??c.a.point,at+'.a'),b:probeB(c.b.world??c.b.point,at+'.b')});
  }
  return {tolerance,contacts};
}
