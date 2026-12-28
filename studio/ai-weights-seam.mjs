import {fields} from './ai-cues.mjs';
import {seamField,seamValues,paintSeam} from './seam-brush.mjs';
import {pairBoundary} from './seam-match.mjs';
import {materialPlan,meshSkin,nearestVertex,trialModel} from './ai-weights-plan.mjs';
import {compareMotion,motionSummary,rounded} from './ai-weights-motion.mjs';
import {maxGlueResidual as maxResidual} from './glue-junctions.mjs';

function nearest(skin,point){
  if(point===undefined)return;
  if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite))
    throw Error('seam.seed 需要来源材料坐标 [x,y]');
  return nearestVertex(skin.mesh.vertices,point).index;
}

function stations(skin,edge){
  const {vertices}=skin.mesh,arc=[0];
  for(let j=1;j<edge.length;j++){
    const [x,y]=vertices[edge[j]],[u,v]=vertices[edge[j-1]];
    arc.push(arc[j-1]+Math.hypot(x-u,y-v));
  }
  return arc;
}

function profile(arc,values,label){
  const ends=Array.isArray(values)?values:[values,values];
  if(ends.length!==2||!ends.every(n=>Number.isFinite(n)&&n>=0&&n<=1))
    throw Error(label+' 需要 0 到 1 的常量或两端数值');
  return arc.map(s=>ends[0]+(ends[1]-ends[0])*(s/arc.at(-1)));
}

function localBrush(rule,a,b,spec){
  fields(spec,['side','field','path','radius','value','feather','falloff','pressures'],'weights.seam.brush');
  const {side='source',field,value}=spec;
  if(!['source','target'].includes(side)||!['priority','influence','weight','minimum'].includes(field))
    throw Error('brush.side 取 source 或 target，field 取 priority、influence、weight 或 minimum');
  if(!Number.isFinite(value)||value<0||value>1)throw Error('brush.value 需要 0 到 1 的数值');
  const tool=field==='weight'||field==='minimum'?field+'s':field;
  const key=seamField(side,tool),mesh=(side==='source'?a:b).mesh;
  const {vertices,prior}=seamValues(mesh,rule[side+'Edge'],tool,rule[key]);
  const next=paintSeam(vertices,prior,spec);
  const count=next.reduce((n,v,i)=>n+Number(v!==prior[i]),0);
  if(!count)throw Error('接缝笔刷未改变数值，请检查材料坐标、半径和当前涂权');
  rule[key]=next;
  return {side,field,count};
}

function pairing(model,spec){
  const {id,seed}=spec,old=model.rig.sharedEdges?.find(s=>s.id===id);
  if(typeof id!=='string'||!id.trim())throw Error('seam.id 需要接缝名');
  const a=meshSkin(model,spec.source??old?.source),b=meshSkin(model,spec.target??old?.target);
  if(old){
    if(seed!==undefined||old.source!==a.id||old.target!==b.id)
      throw Error('已有接缝沿用已涂权的配对，更换材料或重配请使用新接缝名');
    return {rule:{...old,mode:'both'},commands:[],fresh:false};
  }
  const {records}=materialPlan(model);
  const root=skin=>records.find(r=>r.id===skin.target).root;
  const {sourceEdge,targetEdge,commands}=pairBoundary(a,b,root(a),root(b),nearest(a,seed));
  const rule={id,mode:'both',source:a.id,target:b.id,sourceEdge,targetEdge,radius:0};
  return {rule,commands,fresh:true};
}

function rejection(result,spec){
  const {first,worst,gap,residual,at,junctionIssue:issue,residualAt}=result,problem=first??worst;
  if(!problem&&issue){
    const error=Error('接缝 '+issue.id+' 在 '+residualAt+' 秒的截点 '+issue.station+' 残差 '+rounded(residual));
    error.at='weights.seam';
    error.hint=issue.cause==='lockedPath'?'交汇处另有扣紧的接缝，请检查闭环内各侧贴合权重':
      issue.cause==='fixed'?'同一交点的固定位置互相冲突，请只保留一个主导端或对齐动作':'请核对交点坐标精度';
    return error;
  }
  const error=problem?Error(problem.id+' 在 '+problem.time+' 秒的面 '+problem.face+' 仍有折叠或面积不足，累计 '+result.unresolved+' 次'):
    Error('接缝 '+spec.id+' 峰值间隙 '+rounded(gap)+'，时刻 '+(at??0)+' 秒，残差 '+rounded(residual));
  error.at='weights.seam';
  error.hint=problem?'请扩大 radius、调整 priority 或缩小动作幅度':'请检查贴合参数、相交接缝和 maxGap';
  return error;
}

function fails(result,spec,strict){
  return (strict?result.unresolved:result.added)||result.residual>maxResidual||result.gap>(spec.maxGap??Infinity)+maxResidual;
}

export function checkSeam(result,spec){
  if(fails(result,spec,true))throw rejection(result,spec);
}

export function planSeam(model,spec,times,strict){
  fields(spec,['id','source','target','seed','radius','sourceRadius','strength','parameter','priority','weight','minimum','maxGap','brush'],'weights.seam');
  const {rule,commands,fresh}=pairing(model,spec);
  const base=trialModel(model,commands),selected=new Set([rule.source,rule.target]);
  const a=meshSkin(base,rule.source),b=meshSkin(base,rule.target);
  const arc=stations(a,rule.sourceEdge),other=stations(b,rule.targetEdge);
  for(const name of ['radius','sourceRadius','strength','parameter'])if(spec[name]!==undefined)rule[name]=spec[name];
  if(spec.priority!==undefined){
    rule.sourceWeights=profile(arc,spec.priority,'priority');
    rule.targetWeights=rule.sourceWeights.map(n=>1-n);
  }
  if(spec.weight!==undefined)rule.weights=profile(arc,spec.weight,'weight');
  if(spec.minimum!==undefined)rule.minimums=profile(arc,spec.minimum,'minimum');
  if(spec.maxGap!==undefined&&(!Number.isFinite(spec.maxGap)||spec.maxGap<0))throw Error('maxGap 需要非负数');
  const brush=spec.brush===undefined?undefined:localBrush(rule,a,b,spec.brush);
  const automatic=fresh&&spec.radius===undefined&&spec.sourceRadius===undefined&&!strict;
  let raw,after;
  // A new seam can invert its first ring of triangles. Only widen the
  // feathering radius when the user left it open, with no loss of adhesion.
  for(const spread of automatic?[0,1,2,4]:[0]){
    const radius=length=>spread*length/(arc.length-1);
    const value=spread?{...rule,radius:radius(other.at(-1)),sourceRadius:radius(arc.at(-1))}:rule;
    const command={op:'seam.set',value};
    const trial=trialModel(base,[command]);
    const replay=compareMotion(base,trial,selected,times,value);
    after=replay.after;raw??=after;
    if(fails(after,spec,strict))continue;
    const added=commands.reduce((n,c)=>n+c.mesh.vertices.length-meshSkin(model,c.id).mesh.vertices.length,0);
    const report={id:rule.id,stations:arc.length,added,brush,radius:rounded(value.radius??0),sourceRadius:rounded(value.sourceRadius??value.radius??0),
      before:motionSummary(replay.before,true),raw:spread?motionSummary(raw,true):undefined,after:motionSummary(after,true)};
    return {commands:[...commands,command],report};
  }
  throw rejection(after,spec);
}
