import {fields} from './ai-cues.mjs';
import {meshSkin,nearestVertex} from './ai-weights-plan.mjs';
import {poseWeights,pickedMaterial,posedPick,checkPick} from './ai-weights-pick.mjs';
import {rounded} from './ai-weights-motion.mjs';
import {queryOffsets} from './ai-weights-offsets.mjs';
import {deformKeys} from './ai-weights-deform-key.mjs';
import {locateMaterial} from './material-transfer.mjs';
import {interpolateWeights} from './skin-refinement.mjs';
import {anchoredVertices} from './skin-fold-guard.mjs';
import {brushHits,normalizedWeights} from './skin-weights.mjs';
import {stationAmount} from './skin-glue.mjs';

const maxBones=5,maxSeams=3;

function lockCounts(skin,vertices){
  const counts=new Map();
  for(const [bone,set] of Object.entries(skin.weightLocks??{})){
    const count=set===true?vertices.size:set.filter(i=>vertices.has(i)).length;
    if(count)counts.set(bone,count);
  }
  return Object.fromEntries(counts);
}

function seamsAt(rules,skin,points,pick,pose){
  const seams=[];
  for(const rule of rules){
    const side=rule.source===skin.id?'source':rule.target===skin.id?'target':null;
    if(!side)continue;
    const edge=rule[side+'Edge'];
    const {index,distance}=nearestVertex(edge.map(i=>points[i]),pick);
    const other=side==='source'?rule.target:rule.source;
    const item={id:rule.id,side,other,station:index,distance:rounded(distance)};
    if(rule.mode==='both'){
      const a=rule.sourceWeights?.[index]??.5,b=rule.targetWeights?.[index]??.5;
      item.amount=a+b?rounded(stationAmount(rule,index,pose)):0;
      if(a+b)item.sourceShare=rounded(a/(a+b));
    }
    seams.push(item);
  }
  return seams.sort((a,b)=>a.distance-b.distance);
}

function compact(entries){
  return Object.fromEntries(entries.sort((a,b)=>b[1]-a[1]).slice(0,maxBones).map(([k,v])=>[k,rounded(v)]));
}

// A mesh has no single global blend. Use the strongest per-vertex share
// for discovery; point queries still interpolate the requested material.
export function skinInfluences(skin){
  const peaks=new Map();
  for(const weights of skin.vertexWeights??[skin.weights]){
    for(const [id,w] of Object.entries(normalizedWeights(weights??skin.weights)))
      peaks.set(id,Math.max(w,peaks.get(id)??0));
  }
  if(!peaks.size)return {};
  return {[skin.vertexWeights?'peakWeights':'weights']:compact([...peaks]),
    ...peaks.size>maxBones&&{bones:peaks.size}};
}

function sample(skin,material){
  const {from,weights}=locateMaterial(skin.mesh,material);
  const shares=skin.vertexWeights?interpolateWeights(skin.vertexWeights,from,weights):skin.weights;
  return {from,shares:normalizedWeights(shares)};
}

// A film-frame query can hit several meshes. Evaluate the authored pose once,
// but never replace an ambiguous surface with a nearby vertex.
export function pointWeights(model,at){
  let view;
  return (id,pick)=>{
    const skin=model.rig.skins?.find(s=>s.id===id);
    if(!skin?.mesh)return null;
    try{
      view??=poseWeights(model,at);
      const surface=view.read(skin);
      const {shares}=sample(skin,pickedMaterial(surface,pick));
      const entries=Object.entries(shares);
      return {weights:compact(entries),...entries.length>maxBones&&{bones:entries.length}};
    }catch(error){
      if(!['weights.at','weights.pick'].includes(error.at))throw error;
      return {error:error.message};
    }
  };
}

function candidates(model,spec){
  const {at=0,pick,limit=5,cursor=0}=fields(spec,['at','pick','limit','cursor'],'weights');
  checkPick(pick);
  if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isInteger(limit)||limit<1||limit>20)
    throw Error('weights.cursor 需要非负整数，limit 为 1 到 20 之间的整数');
  const view=poseWeights(model,at),items=[];
  let total=0,blocked=0,first;
  for(const skin of model.rig.skins??[]){
    if(!skin.mesh)continue;
    let material;
    try{
      const current=view.read(skin,pick);
      if(!current)continue;
      material=pickedMaterial(current,pick);
    }catch(error){
      if(error.at==='weights.pick')continue;
      if(error.at!=='weights.at')throw error;
      blocked++;first??=error.message;continue;
    }
    if(total++<cursor||items.length>=limit)continue;
    const [bone,weight]=Object.entries(sample(skin,material).shares).sort((a,b)=>b[1]-a[1])[0]??[];
    items.push({id:skin.id,target:skin.target,bone,weight:weight===undefined?undefined:rounded(weight)});
  }
  const next=cursor+items.length;
  return {at,total,items,...next<total&&{next},...blocked&&{blocked,first}};
}

export function queryWeights(model,spec){
  if(spec?.vertices!==undefined)return queryOffsets(model,spec);
  if(spec?.id===undefined)return candidates(model,spec);
  const {id,at=0,radius,bone}=fields(spec,['id','at','pick','material','radius','bone'],'weights');
  if((spec.pick===undefined)===(spec.material===undefined))throw Error('请给一个画布 pick 或局部 material 坐标');
  if(bone!==undefined&&!model.rig.bones?.some(b=>b.id===bone))throw Error('找不到权重骨 '+bone);
  const skin=meshSkin(model,id),view=poseWeights(model,at),surface=view.read(skin);
  const pick=spec.pick===undefined?posedPick(surface,spec.material):spec.pick;
  const material=spec.material===undefined?pickedMaterial(surface,pick):spec.material,{points}=surface;
  const {from,shares}=sample(skin,material);
  const vertices=new Set(radius===undefined?from:brushHits(points,[pick],radius,'constant').map(([i])=>i));
  const rules=model.rig.sharedEdges??[],pins=anchoredVertices(skin,rules),locks=lockCounts(skin,vertices);
  const {index,distance}=nearestVertex(points,pick),seams=seamsAt(rules,skin,points,pick,view.pose);
  const result={id:skin.id,target:skin.target,at,material:material.slice(),weights:compact(Object.entries(shares)),
    nearest:{vertex:index,distance:rounded(distance)},hits:vertices.size,pinned:[...vertices].filter(i=>pins.has(i)).length};
  const deform=deformKeys(model,skin,at,view);
  if(deform)result.deform=deform.info;
  if(skin.foldGuard?.joint)result.joint={...skin.foldGuard.joint};
  if(spec.material!==undefined)result.pick=pick;
  if(Object.keys(shares).length>maxBones)result.bones=Object.keys(shares).length;
  if(Object.keys(locks).length)result.locks=compact(Object.entries(locks));
  if(Object.keys(locks).length>maxBones)result.lockedBones=Object.keys(locks).length;
  if(bone)result.bone={id:bone,weight:Object.hasOwn(shares,bone)?rounded(shares[bone]):0,
    locked:Object.hasOwn(locks,bone)?locks[bone]:0};
  if(seams.length)result.seams=seams.slice(0,maxSeams);
  if(seams.length>maxSeams)result.seamCount=seams.length;
  if(!vertices.size)result.hint='当前位置没有命中顶点。请让 radius 大于最近顶点的距离';
  return result;
}
