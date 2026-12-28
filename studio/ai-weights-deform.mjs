import {fields} from './ai-cues.mjs';
import {at as transform,invert} from './geometry.mjs';
import {anchoredVertices} from './skin-fold-guard.mjs';
import {brushHits,vertexWeights} from './skin-weights.mjs';
import {meshSkin,trialModel} from './ai-weights-plan.mjs';
import {poseWeights,pickedMaterial,posedPick} from './ai-weights-pick.mjs';
import {deformEdit} from './ai-weights-deform-key.mjs';
import {rounded} from './ai-weights-motion.mjs';

const maxMaterials=8,maxPasses=4,pointTolerance=1e-4,probeFraction=1e-5;
const pair=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite);
const difference=(p,q)=>[p[0]-q[0],p[1]-q[1]];
const add=(p,q)=>[p[0]+q[0],p[1]+q[1]];
const failure=(detail,hint)=>Object.assign(Error(detail),{at:'weights.deform.move',hint});

function footprint(model,skin,points,pick,{radius,feather,bone,keepPins=true}){
  if(bone!==undefined&&!model.rig.bones?.some(b=>b.id===bone))throw Error('找不到目标骨 '+bone);
  const fixed=keepPins?anchoredVertices(skin,model.rig.sharedEdges):new Set();
  const derived=new Set(skin.mesh.refinements?.map(r=>r.vertex));
  const hits=brushHits(points,[pick],radius,'linear',{feather});
  const active=hits.filter(([i])=>!fixed.has(i)&&!derived.has(i)&&
    (bone===undefined||vertexWeights(skin,i)?.[bone]>0));
  if(!active.length)throw failure('选区没有可改的独立顶点',
    '用 weights 查询附近的权重、锁点或接缝。可扩大 radius、换一根骨或修改加密前的控制点');
  return {active,skipped:hits.length-active.length};
}

function corrected(skin,base,active,bone,delta){
  const rows=base?structuredClone(base):skin.mesh.vertices.map(()=>[0,0]);
  for(const [i,w] of active){
    const row=rows[i];
    const offset=bone===undefined?row:((row[2]??={})[bone]??=[0,0]);
    offset[0]+=w*delta[0];offset[1]+=w*delta[1];
  }
  return rows;
}

function pointAt(model,view,{id,material}){
  return posedPick(view.read(meshSkin(model,id)),material);
}

function errorFor(point,report){
  return difference(add(report.pick,report.move),point);
}

export function checkDeform(model,report){
  const view=poseWeights(model,report.at);
  let moved,error=0;
  for(const anchor of [report,...report.also??[]]){
    const actual=pointAt(model,view,anchor);
    const gap=Math.hypot(...errorFor(actual,report));
    if(!(gap<=pointTolerance))throw failure(anchor.id+' 的修形锚点在最终动作 '+report.at+' 秒偏差 '+rounded(gap),
      '请检查共用接缝、物理和接触修改，再按新的画布位置修形');
    moved??=difference(actual,report.pick).map(rounded);
    error=Math.max(error,gap);
  }
  return {moved,error:rounded(error)};
}

// Probe the actual brush response on this pose, after rigging, projection,
// Glue and fold correction. Two source directions recover the local 2x2 map.
function compensate(probe,report,step){
  let delta=[0,0],point=report.pick;
  for(let pass=1;pass<=maxPasses;pass++){
    const x=probe(add(delta,[step,0])).point,y=probe(add(delta,[0,step])).point;
    const axes=[...difference(x,point),...difference(y,point)].map(v=>v/step);
    let matrix;
    try{matrix=invert([...axes,0,0]);}
    catch{throw failure('此姿态中修形对锚点的作用不足或退化',
      '检查 bone 的权重、主轴键是否被覆盖和投影方向，或扩大 radius');}
    delta=add(delta,transform(matrix,errorFor(point,report)));
    if(!pair(delta))break;
    const result=probe(delta);
    point=result.point;
    if(Math.hypot(...errorFor(point,report))<=pointTolerance)return {...result,passes:pass};
  }
  throw failure('修形锚点未能到达指定位置','减小 move 或调整选区，检查重叠、接缝和自动防翻影响');
}

function planOne(model,spec,view,skin,anchor){
  const d=spec.deform,{at,move,bone}=d,surface=view.read(skin);
  const pick=anchor??d.pick??posedPick(surface,d.material);
  const material=anchor||d.pick?pickedMaterial(surface,pick):d.material;
  const {active,skipped}=footprint(model,skin,surface.points,pick,d);
  const {base,commands,...timing}=deformEdit(model,skin,spec,view);
  const report={id:skin.id,...timing,at,pick,move,material,bone,vertices:active.length,skipped};
  function probe(delta){
    const ops=commands(corrected(skin,base,active,bone,delta));
    const target=trialModel(model,ops);
    return {commands:ops,target,point:pointAt(target,poseWeights(target,at),report)};
  }
  const extent=skin.mesh.vertices.reduce((max,p)=>Math.max(max,Math.hypot(...difference(p,material))),0);
  const result=compensate(probe,report,extent*probeFraction);
  report.passes=result.passes;
  return {report,commands:result.commands,target:result.target};
}

export function planDeform(model,spec){
  const d=fields(spec.deform,['id','at','pick','material','move','radius','bone','feather','keepPins','key','clip','also'],'weights.deform');
  const {move,also=[]}=d;
  if((d.pick===undefined)===(d.material===undefined))throw Error('weights.deform 需给 pick 或 material 中的一项');
  if(!pair(move)||Math.hypot(...move)<=pointTolerance)throw Error('weights.deform.move 需要有效的非零画布位移 [dx,dy]');
  if(d.key!==undefined&&typeof d.key!=='boolean'&&!(typeof d.key==='string'&&d.key.trim()))
    throw Error('weights.deform.key 需要布尔值或活动片段 ID');
  if(d.keepPins!==undefined&&typeof d.keepPins!=='boolean')throw Error('weights.deform.keepPins 需要布尔值');
  if(!Array.isArray(also)||also.length>=maxMaterials)throw Error('weights.deform.also 可追加至多 '+(maxMaterials-1)+' 片材料');
  if(also.length&&d.key)throw Error('weights.deform.also 用于新增组合修形层，改已有键时请单独选择材料');
  const skins=[d.id,...also].map(id=>meshSkin(model,id));
  if(new Set(skins.map(s=>s.id)).size!==skins.length)throw Error('weights.deform.also 不能重复选择同一材料');
  const view=poseWeights(model,d.at);
  const first=planOne(model,spec,view,skins[0]);
  if(!also.length)return first;
  // Each overlapping sheet can have its own rest transform and vertex layout.
  // Use one material point per sheet and one common clip for the final replay.
  const {report,commands}=first;
  const rows=commands[0].propertyTracks;
  report.also=[];
  for(const skin of skins.slice(1)){
    const item=planOne(model,spec,view,skin,report.pick);
    const {id,material,vertices,skipped,passes}=item.report;
    rows.push({...item.commands[0].propertyTracks[0],id:'retouch'+(rows.length+1)});
    report.also.push({id,material,vertices});
    report.vertices+=vertices;report.skipped+=skipped;
    report.passes=Math.max(report.passes,passes);
  }
  return {report,commands,target:trialModel(model,commands)};
}
