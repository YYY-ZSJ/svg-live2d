import {at} from './geometry.mjs';
import {materialSamples} from './ai-weights-plan.mjs';

export const rounded=n=>+n.toPrecision(7);

function record(){
  return {folds:0,unresolved:0,corrected:0,correction:0,gap:0,residual:0,added:0};
}

function gap(rows,rule){
  const side=id=>rows.find(r=>r.skin.id===id).state;
  const a=side(rule.source),b=side(rule.target);
  let peak=0;
  for(const [j,i] of rule.sourceEdge.entries()){
    const [x,y]=at(a.base,a.points[i]),[u,v]=at(b.base,b.points[rule.targetEdge[j]]);
    peak=Math.max(peak,Math.hypot(x-u,y-v));
  }
  if(!Number.isFinite(peak))throw Error('无法检查接缝 '+rule.id+' 在保护后的间隙');
  return peak;
}

function frameAt(sample,time,report,rule,prior,inspect){
  let frame;
  const rows=sample(time,value=>{frame=value;});
  inspect?.(rows,time,frame);
  const issues=new Map();
  for(const {skin} of rows){
    const id=skin.target??skin.id,guard=frame.meshes[id]?.guard;
    const folds=frame.folded[id]??[],bad=guard?.unresolved??folds;
    report.folds+=folds.length;report.unresolved+=bad.length;
    report.corrected+=Math.max(0,(guard?.before??0)-folds.length);
    report.correction=Math.max(report.correction,guard?.maxDisplacement??0);
    if(guard?.maxDisplacement||bad.length){
      report.affected??=new Map();
      if(!report.affected.has(skin.id))report.affected.set(skin.id,time);
    }
    if(Number.isFinite(guard?.minimumAfter))report.minimum=Math.min(report.minimum??Infinity,guard.minimumAfter);
    if(!bad.length)continue;
    issues.set(id,new Set(bad));
    if(bad.length>(report.worst?.count??0))report.worst={time,id,face:bad[0],count:bad.length};
    if(prior)for(const face of bad)if(!prior.get(id)?.has(face)){
      report.added++;report.first??={time,id,face};
    }
  }
  if(rule){
    const value=gap(rows,rule);
    if(value>report.gap){report.gap=value;report.at=time;}
    const edge=frame.sharedEdges[rule.id];
    if(edge?.priorityConflict)report.priorityConflict??={...edge.priorityConflict,time};
    const residual=Math.max(edge?.residualErrorPx??0,edge?.junctionIssue?.error??0);
    if(residual>report.residual){
      report.residual=residual;
      report.residualAt=time;
      report.junctionIssue=edge.junctionIssue;
    }
  }
  return issues;
}

// Both passes include joint correction, Glue and post-pose fold protection.
// Compare affected faces by ID at the same time, not just aggregate counts.
export function compareMotion(source,target,selected,times,rule,inspect){
  const before=record(),after=record();
  const a=materialSamples(source,selected),b=materialSamples(target,selected);
  for(const time of times){
    const prior=frameAt(a,time,before,rule,undefined,inspect?.before);
    frameAt(b,time,after,rule,prior,inspect?.after);
  }
  return {before,after};
}

export function motionSummary({folds,unresolved,corrected,correction,gap,at,residual,worst,added,priorityConflict,junctionIssue,residualAt},seam){
  const result={folds,unresolved};
  if(corrected)result.corrected=corrected;
  if(correction)result.correction=rounded(correction);
  if(added)result.added=added;
  if(worst)result.worst=worst;
  if(seam){
    result.gap=rounded(gap);
    if(at!==undefined)result.at=at;
    if(residual>0)result.residual=rounded(residual);
    if(priorityConflict)result.priorityConflict=priorityConflict;
    if(junctionIssue)result.junctionIssue={...junctionIssue,time:residualAt,error:rounded(residual)};
  }
  return result;
}

export function inspectMotion(model,selected,times,rule,inspect){
  const sample=materialSamples(model,selected),report=record();
  for(const time of times)frameAt(sample,time,report,rule,undefined,inspect);
  return report;
}
