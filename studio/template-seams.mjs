import {materialOverlap} from './material-overlap.mjs';
import {sameMaterialPoint} from './material-transfer.mjs';
import {checkSharedEdges} from './skin-shared-edge.mjs';
import {edgeKey} from './skin-topology.mjs';
import {alignTemplateSeams} from './template-seam-align.mjs';

export function selectedSeams(rig,selected){
  return (rig.sharedEdges??[]).filter(s=>selected.has(s.source)&&selected.has(s.target));
}

// A station must be an actual target vertex. A nearby point or an interpolated
// brush sample cannot stand in for a missing edge pin.
function stations({original,mesh},edge){
  if(original===mesh)return [...edge];
  return edge.map(i=>{
    const p=original.vertices[i];
    const matches=mesh.vertices.flatMap((q,k)=>sameMaterialPoint(p,q)?[k]:[]);
    if(matches.length!==1)throw Error('目标网格缺少唯一的对应截点 '+i);
    return matches[0];
  });
}

function influence({original,mesh,material},values){
  if(original===mesh)return [...values];
  const next=material.scalars(values).map(v=>Math.min(1,v));
  const {oldArea,newArea,shared,compare}=materialOverlap(original,mesh);
  const field=rows=>rows.map(v=>[v,0]);
  const peak=compare(field(values),field(next));
  if(!peak||peak.distance>1e-12||Math.max(Math.abs(oldArea-shared),Math.abs(newArea-shared))>oldArea*1e-8)
    throw Error('目标分面无法保留接缝影响笔迹');
  return next;
}

function radius(value,space){
  if(!value)return value;
  const [x,y]=space.vector([1,1]).map(Math.abs);
  if(Math.abs(x-y)>Math.max(x,y)*1e-8)throw Error('材料横纵缩放不同，单一胶合半径无法保形，请核对部件局部边界');
  return value*x;
}

function pair(rule,tpl,links,axis,{prefix='copy-',alignSeams}){
  const out={...structuredClone(rule),id:prefix+rule.id};
  for(const side of ['source','target']){
    const id=rule[side],link=links.get(id);
    if(!tpl.selectedSkins.includes(id)||!link?.material)throw Error('请同时选中并映射两侧蒙皮，未匹配 '+id);
    out[side]=link.id;
    if(!alignSeams)out[side+'Edge']=stations(link,rule[side+'Edge']);
  }
  if(rule.parameter){
    const param=axis(rule.parameter);
    if(!param||param.convert(0)!==0||param.convert(1)!==1)throw Error('贴合参数缺失或取值范围不匹配 '+rule.parameter);
    out.parameter=param.name;
  }
  return out;
}

function profile(rule,out,links){
  for(const side of ['source','target']){
    const field=side+'Influence',id=rule[side];
    if(rule[field])out[field]=influence(links.get(id),rule[field]);
  }
  if(rule.radius!=null)out.radius=radius(rule.radius,links.get(rule.target).space);
  if(rule.mode==='both'||rule.sourceRadius!=null){
    const r=radius(rule.sourceRadius??rule.radius,links.get(rule.source).space);
    if(rule.sourceRadius!=null||r!==out.radius)out.sourceRadius=r;
  }
}

function sameEdge(a,b){
  return a.source===b.source&&a.target===b.target&&(a.mode??'follow')===(b.mode??'follow')&&a.parameter===b.parameter&&
    ['sourceEdge','targetEdge'].every(k=>a[k].length===b[k].length&&a[k].every((v,i)=>v===b[k][i]));
}

function overlaps(a,b){
  const other=a.source===b.source&&a.target===b.target?b.sourceEdge:
    a.source===b.target&&a.target===b.source?b.targetEdge:null;
  if(!other)return false;
  const segments=new Set(other.slice(1).map((v,i)=>edgeKey(other[i],v)));
  return a.sourceEdge.slice(1).some((v,i)=>segments.has(edgeKey(a.sourceEdge[i],v)));
}

export function transferSeams(tpl,{skins,rig,index,tree,axis},options,report){
  let incoming=tpl.sharedEdges??[];
  if(options.alignSeams&&incoming.length){
    const plan=alignTemplateSeams(tpl,skins,rig,options);
    incoming=plan.rules;skins=plan.links;rig=plan.rig;
    report.commands.push(...plan.commands);
    report.alignment={summary:plan.summary,ids:[]};
  }
  const rules=[...rig.sharedEdges??[]];
  for(const rule of incoming){
    try{
      const next=pair(rule,tpl,skins,axis,options);
      const prior=rig.sharedEdges?.find(s=>sameEdge(s,next));
      if(prior&&!options.replaceBindings){
        report.notes.push(rule.id+' → '+prior.id+'　沿用已有接缝');
        report.alignment?.ids.push(prior.id);
        report.keptSeams=(report.keptSeams??0)+1;
        continue;
      }
      if(rules.some(s=>s.id===next.id||overlaps(s,next)))throw Error('已有同名或重叠接缝，请保留目标绑定或核对前缀');
      profile(rule,next,skins);
      checkSharedEdges({...rig,sharedEdges:[...rules,next]},index,tree);
      rules.push(next);
      report.alignment?.ids.push(next.id);
      report.commands.push({op:'seam.set',value:next});
      report.notes.push(rule.id+' → '+next.id+'　接缝 '+next.sourceEdge.length+' 对');
    }catch(e){
      const message='接缝 '+rule.id+'　'+e.message;
      if(options.alignSeams)throw Object.assign(Error(message),{at:'transfer.alignSeams',
        hint:'检查两侧局部边界、材料外边和已有手修，补点与配对须一起成功'});
      report.skipped.push(message);
    }
  }
}
