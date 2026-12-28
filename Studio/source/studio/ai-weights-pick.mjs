import {fields} from './ai-cues.mjs';
import {materialPlan,meshSkin,trialModel} from './ai-weights-plan.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {surfaceEvaluator} from './surface-evaluator.mjs';
import {inverseSurfaceMap,materialPoint,posedSurfacePoint} from './exposure-mesh.mjs';
import {brushTargets,brushEdits} from './weight-stroke.mjs';
import {gridSkin} from './material-grid.mjs';
import {boundsFor,measureRigParts} from './ai-rig-targets.mjs';
import {indexTree} from './document-read.mjs';

const positionKeys=['id','bone','path','at','pick','radius','also'];
const paintKeys=['mode','weight','strength','feather','falloff','pressures','keepPins','grid'];

function unavailable(id,message){
  const error=Error(id+' '+message);
  error.at='weights.at';
  error.hint='请改选可见、展开且不重叠的时刻。也可去掉 at，直接用局部材料 path';
  throw error;
}

function hidden(entry){
  for(let item=entry;item;item=item.ancestor){
    const a=item.node[1];
    if(a.display==='none'||['hidden','collapse'].includes(a.visibility)||Number(a.opacity)===0||
       /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|opacity\s*:\s*0(?:\.0+)?%?\s*(?=;|$))/i.test(a.style??''))return true;
  }
  return false;
}

function surface(record,states,frame,entries,probe){
  const {id}=record,mesh=frame.meshes[id];
  if(probe){
    const points=mesh?.surfaceMap?.svg;
    if(!points||probe.some((v,i)=>points.every(p=>p[i]<v)||points.every(p=>p[i]>v)))return;
  }
  if(hidden(entries.get(id))){
    if(probe)return;
    unavailable(id,'在原画或父组中隐藏');
  }
  for(let item=record;item;item=item.parent){
    const state=states.get(item);
    if(state.hidden||state.alpha===0){
      if(probe)return;
      unavailable(id,'在当前姿态隐藏');
    }
    if(item!==record&&!state.matrix)unavailable(id,'的父组 '+item.id+' 也在网格变形，无法单独反算');
  }
  if(mesh?.projection?.edgeOn)unavailable(id,'投影侧对镜头');
  if(!mesh?.surfaceMap)unavailable(id,'没有可逆的已求值网格');
  const map=mesh.surfaceMap;
  try{
    const cells=inverseSurfaceMap(map,frame.folded[id]);
    return {map,points:map.svg,cells};
  }catch{unavailable(id,'网格折叠、重叠或退化，反算位置不唯一');}
}

// Positions include constraints, Deform, joint corrections, Glue and the
// final fold guard. Keep the radius and pressure in drawing coordinates.
function presented(model,at){
  const plan=materialPlan(model,{inspect:true});
  const {states,evaluateFrame}=surfaceEvaluator(model,plan);
  const {frame,pose,context}=evaluateFrame(sampleAuthoredMotion(model,at),{time:at,animation:true,inspectGeometry:true});
  const records=new Map(plan.records.map(r=>[r.id,r]));
  return {pose,context,read(skin,probe){
    const r=records.get(skin.target);
    if(!r)unavailable(skin.id,'找不到已求值的蒙皮');
    return surface(r,states,frame,plan.entries,probe);
  }};
}

export function poseWeights(model,at){
  if(!Number.isFinite(at)||at<0||at>model.animation.duration)throw Error('weights.at 需要主轴内的秒数');
  try{return presented(model,at);}
  catch(error){
    error.at??='weights.at';
    error.hint??='请检查此时的父组变换、导向线和投影，或改用展开的姿态';
    throw error;
  }
}

export function checkPick(pick){
  if(!Array.isArray(pick)||pick.length!==2||!pick.every(Number.isFinite))
    throw Error('weights.pick 需要 [画布x,画布y]');
}

export function pickedMaterial({cells},pick){
  checkPick(pick);
  try{return materialPoint(cells,pick);}
  catch{
    const error=Error('画布点在所选网格外');
    error.at='weights.pick';error.hint='请用 see 查看该时刻，核对部件名、原画范围和画布坐标';
    throw error;
  }
}

export function posedPick({map},material){
  if(!Array.isArray(material)||material.length!==2||!material.every(Number.isFinite))
    throw Error('weights.material 需要局部坐标 [x,y]');
  return posedSurfacePoint(map,material);
}

// Sampling the old rigid weights at every grid vertex keeps the unpainted
// region attached to exactly the same bones, including a mixed rigid bind.
export function strokeGrid(model,{id,grid}){
  if(!Array.isArray(grid)||grid.length!==2)throw Error('weights.stroke.grid 需要 [列,行]');
  const {rig}=model,skins=rig.skins?.filter(s=>s.id===id||s.target===id)??[];
  if(skins.length!==1||!skins[0].weights||skins[0].mesh)
    throw Error('weights.stroke.grid 只用于唯一的刚性蒙皮，已有网格请去掉 grid');
  const part={id:skins[0].target},index=indexTree(model.source.svg);
  const {measured}=measureRigParts({model,index},[part]);
  const skin=gridSkin(rig,part.id,boundsFor(part,measured),...grid);
  const value={...skin,render:'path',foldGuard:{}};
  const command={op:'skin.set',value};
  return {command,target:trialModel(model,[command])};
}

export function weightBrush(model,spec,kind){
  const lock=kind==='lock';
  fields(spec,[...positionKeys,...(lock?['locked']:paintKeys)],'weights.'+kind);
  const {also=[],pick,grid,at=pick===undefined?undefined:0,...input}=spec;
  if(!Array.isArray(also))throw Error(kind+'.also 需要追加蒙皮列表');
  if(lock&&typeof input.locked!=='boolean')throw Error('weights.lock.locked 需要 true 或 false');
  if(!model.rig.bones?.some(b=>b.id===input.bone))throw Error('找不到权重骨 '+input.bone);
  if(pick!==undefined&&input.path!==undefined)throw Error('请在 pick 单点和 path 笔迹中选择一种');
  const skin=meshSkin(model,input.id),ids=also.map(id=>meshSkin(model,id).id);
  const cmd={op:lock?'skin.lock':'skin.brush',keepPins:true,...input,id:skin.id};
  if(at===undefined)return {cmd,ids};
  const pose=poseWeights(model,at),targets=brushTargets(model,cmd,ids);
  for(const row of targets){
    const current=pose.read(row.skin);
    if(row.skin===skin&&pick!==undefined){
      pickedMaterial(current,pick);
      cmd.path=[pick];
    }
    row.points=current.points;
  }
  return {cmd,ids,targets,at};
}

export function planWeightLock(model,spec){
  const {cmd,ids,targets,at}=weightBrush(model,spec,'lock');
  const {commands}=brushEdits(model,cmd,ids,targets);
  const vertices=commands.reduce((n,c)=>n+c.vertices.length,0);
  const report={bone:cmd.bone,locked:cmd.locked,meshes:commands.length,vertices,at};
  return {report,commands,target:trialModel(model,commands)};
}
