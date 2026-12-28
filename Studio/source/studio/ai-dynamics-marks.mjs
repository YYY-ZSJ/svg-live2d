import {fields} from './ai-cues.mjs';
import {materialPlan} from './ai-weights-plan.mjs';
import {indexTree} from './document-read.mjs';
import {localGeometry} from './vector-layout-geometry.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {surfaceEvaluator} from './surface-evaluator.mjs';
import {orderSurfaces} from './surface-plan.mjs';
import {transferMap} from './material-transfer.mjs';
import {at,mul} from './geometry.mjs';

function invalid(message,path='dynamics.bake.marks'){
  return Object.assign(Error(message),{at:path,hint:'用 find 查已绑定的绘片 ID。可直接填 ["capeTail"]，或指定 [{target:"tassel",point:[0,93]}]'});
}

function marksFor(spec,records){
  if(!Array.isArray(spec)||!spec.length)throw invalid('marks 需要非空绘片列表');
  return spec.map((item,i)=>{
    const path='dynamics.bake.marks['+i+']';
    const mark=typeof item==='string'?{target:item}:item;
    try{fields(mark,['target','point'],path);}
    catch(error){throw invalid(error.message,path);}
    const {target,point}=mark;
    if(typeof target!=='string'||!target.trim())throw invalid('需要绘片或蒙皮 ID',path);
    const hits=records.filter(r=>r.skin&&(r.id===target||r.skin.id===target));
    if(hits.length!==1)throw invalid('需要唯一的蒙皮或刚性绘片 '+target,path);
    if(point!==undefined&&(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite)))
      throw invalid('绘片 '+target+' 的 point 需要局部坐标 [x,y]',path);
    const record=hits[0],mesh=record.skin.mesh;
    let pick;
    if(mesh&&point){
      try{pick=transferMap(mesh,[point]).vectors;}
      catch(error){throw invalid(target+' · '+error.message,path);}
    }
    return {record,point,pick,path};
  });
}

// An affine surface attains its largest displacement over a rectangle at a
// corner. A deformed triangle needs its real vertices, including interior ones.
export function prepareMarks(model,spec){
  let plan;
  try{plan=materialPlan(model);}
  catch(error){throw invalid(error.message);}
  const rows=marksFor(spec,plan.records);
  const rigid=rows.filter(r=>!r.point&&!r.record.skin.mesh).map(r=>r.record.id);
  const boxes=rigid.length&&localGeometry(model,indexTree(model.source.svg),rigid);
  for(const row of rows){
    if(row.point||row.record.skin.mesh)continue;
    const target=row.record.id,box=boxes.get(target);
    if(!box?.bounds||box.error)throw invalid(target+' 无法量测包围盒，请指定 point',row.path);
    const [x,y,u,v]=box.bounds;
    row.corners=[[x,y],[u,y],[u,v],[x,v]];
  }
  return {plan,rows};
}

// Expand a copy, leaving the full plan intact for replay. A linked mesh
// or glued edge can depend on bones outside the selected hierarchy.
export function markClock({rows}){
  const records=rows.map(r=>r.record),bones=new Set(),deforms=new Set();
  orderSurfaces(records);
  for(const {skin,link} of records){
    for(const weights of skin?.vertexWeights??[skin?.weights])
      for(const id in weights)if(weights[id]>0)bones.add(id);
    if(skin?.foldGuard?.joint)bones.add(skin.foldGuard.joint.bone);
    if(skin?.id)deforms.add(skin.id);
    if(link?.deformId)deforms.add(link.deformId);
  }
  return {bones,deforms,targets:new Set(records.map(r=>r.id))};
}

function probes(states,rows){
  return rows.map(({record:r,point,pick,path,corners})=>{
    const state=states.get(r),mesh=r.skin.mesh,target=r.id;
    return time=>{
      for(let p=r.parent;p;p=p.parent)if(!states.get(p).matrix)
        throw invalid(target+' 在 '+time+' 秒的父组 '+p.id+' 也在网格变形，无法独立核验',path);
      const matrix=mesh?state.base:mul(state.matrix,r.root);
      const local=mesh?(pick?pick(state.points):state.points):(corners??[point]);
      return {target,point,corners,points:local.map(p=>at(matrix,p))};
    };
  });
}

// Use the same solved frame for both bone and artwork checks, including
// display projection, skinning, joint correction, glue and the fold guard.
export function* markedFrames(model,frames,{plan,rows}){
  const {states,evaluateFrame}=surfaceEvaluator(model,plan);
  const read=probes(states,rows);
  for(const tick of frames){
    const {time}=tick;
    const {frame}=evaluateFrame(sampleAuthoredMotion(model,time),{time,animation:true});
    const world=new Map(Object.entries(frame.bones));
    const solvedWorld=frame.solvedBones?new Map(Object.entries(frame.solvedBones)):world;
    yield {...tick,skeleton:{world,solvedWorld,projected:!!frame.solvedBones},marks:read.map(f=>f(time))};
  }
}

export function observeMarks(report,frame,replay){
  const summary=report.marks??={count:frame.marks.reduce((n,r)=>n+r.points.length,0),maxError:0};
  let error=0;
  for(const [i,{target,point,corners,points}] of frame.marks.entries()){
    const next=replay.marks[i].points;
    for(let j=0;j<points.length;j++){
      const distance=Math.hypot(points[j][0]-next[j][0],points[j][1]-next[j][1]);
      if(!Number.isFinite(distance))throw invalid(target+' 在 '+frame.time+' 秒的材料点无效');
      if(distance<=error)continue;
      error=distance;
      if(error<=report.maxError)continue;
      report.maxError=error;
      report.worst={target,time:frame.time,between:!!frame.between};
      if(frame.boundary)report.worst.boundary=true;
      if(point||corners)report.worst.point=point??corners[j];
      else report.worst.vertex=j;
    }
  }
  summary.maxError=Math.max(summary.maxError,error);
  return error;
}
