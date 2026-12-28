import {bakeProbes} from './bake-grid.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {propertySampler} from './property-sampler.mjs';
import {bindParameterTracks} from './parameter-cycle.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {readBones} from './interop-spine-bones.mjs';
import {readBoneTracks,neighbor32} from './interop-spine-tracks.mjs';
import {boneIssue} from './interop-asset-spine-bone-plan.mjs';

const switches={ik:['mix'],physics:['value'],path:['mixRotate','mixX','mixY'],
  transform:['mixRotate','mixX','mixY','mixScaleX','mixScaleY','mixShearY']};

// Keep definitions and original clips active. Every supported constraint that
// writes to a recorded bone must be neutral in this output animation alone.
function mutedRules(data,take,targets){
  let count=0;
  for(const [type,fields] of Object.entries(switches))for(const rule of data[type]??[]){
    if(!(rule.bones??[rule.bone]).some(id=>targets.has(id)))continue;
    const track=take[type]?.[rule.name];
    const keys=type==='path'||type==='physics'?track?.mix:track;
    if(!keys?.length||keys[0].time!==0||keys.some(k=>fields.some(f=>k[f]!==0)))
      throw boneIssue('约束 '+rule.name+' 仍会重复影响已合入的骨','请检查约束的混合轨，或仅合入其他骨');
    count++;
  }
  return count;
}

function replay(data,animation,affected,origin,duration){
  const subset=list=>list.filter(b=>affected.has(b.name));
  const losses=[],rows=[],limits=new Map();
  const {byBone}=readBones({bones:subset(data.bones)},origin,losses,[]);
  const selected=Object.create(null);
  for(const [id,axes] of Object.entries(animation.bones??{}))if(affected.has(id)){
    selected[id]=Object.fromEntries(Object.entries(axes).map(([name,keys])=>
      [name,keys.map(k=>({...k,value:Math.fround(k.value)}))]));
  }
  const hasRules=Object.keys(switches).some(type=>data[type]?.length);
  const tracks=readBoneTracks('主轴',{bones:selected},byBone,limits,losses,rows,hasRules);
  if(losses.length||byBone.size!==affected.size)throw boneIssue('骨轨回读不完整 '+(losses[0]??''),'请检查父子层级和切换时钟');
  const parameters=Object.fromEntries([...limits].map(([id,p])=>[id,{...p,timePrecision:'float32'}]));
  const model={rig:{bones:[...byBone.values()],parameters},pose:{},animation:{duration,tracks,propertyTracks:rows}};
  const pose=bindParameterTracks(model),props=propertySampler(model),solve=animatedSkeleton(model);
  return t=>solve(pose(t),props(t)).world;
}

// Inspect each emitted float32 tick and its two observable neighbors too.
// Frame-grid quarters alone can miss a one-tick key after an inverse step.
function* probes({frames,merged},clock,take,targets){
  yield* bakeProbes(frames);
  const times=new Set(),duration=frames.at(-1).time;
  for(const id of targets)for(const axis of Object.values(take.bones[id]))
    for(const {time} of axis)times.add(Math.fround(time));
  for(const t of [...times].sort((a,b)=>a-b)){
    for(const d of [-1,0,1]){
      const time=neighbor32(t,d);
      if(time>=0&&time<=duration)yield {time};
    }
  }
  // A narrow continuous peak can vanish when nearby authored keys coalesce.
  for(const time of merged)yield {time,merged:true};
  yield* clock.switches();
}

export function proveBones(model,plan,view,data,take,origin,clock,report){
  const {outputTime}=view,{targets,affected}=plan;
  report.boneMuted=mutedRules(data,take,targets);
  const actual=replay(data,take,affected,origin,Math.fround(model.animation.duration));
  const bones=model.rig.bones.filter(b=>targets.has(b.id));
  let mergedPeak=false;
  for(const {time,out=outputTime(time),skeleton,merged} of evaluateFrames(model,probes(view,clock,take,targets),{bones})){
    const current=actual(out),raw=out===time?current:actual(time);
    report.boneChecks++;
    for(const {id,length} of bones){
      const expected=skeleton.world.get(id),matrix=current.get(id);
      const error=boneDeviation(matrix,expected,length);
      if(!Number.isFinite(error))throw boneIssue(id+' 在 '+time+' 秒的矩阵回读无效','请核对该骨的继承方式、缩放和剪切');
      if(error>report.boneMaxError){
        Object.assign(report,{boneMaxError:error,boneTarget:id,boneTime:time});
        mergedPeak=merged;
      }
      const rawError=boneDeviation(raw.get(id),expected,length);
      if(rawError>report.boneRawError){
        report.boneRawError=rawError;
        if(report.boneSnapped)Object.assign(report,{boneRawTarget:id,boneRawTime:time});
      }
      for(let i=0;i<6;i++)report.boneMatrixError=Math.max(report.boneMatrixError,Math.abs(expected[i]-matrix[i]));
    }
  }
  if(report.boneMaxError>report.boneTolerance)throw boneIssue(report.boneTarget+' 在 '+report.boneTime+
    ' 秒的世界骨轴误差 '+report.boneMaxError+' 超过 '+report.boneTolerance,
    mergedPeak?'单精度采样合并了邻近时刻，请拉开该骨上的密集关键帧或将动作分段':
      !report.boneSnapped&&model.rig.constraints?.some(c=>c.type==='path'&&plan.rules.has(c.id))?
        '路径方向可能突然变化，请先查目标方向。可试 bake.snapSteps:true，再核对原时钟偏差':
        '请核对该处的路径方向、阶跃或物理步进，拆分急转或错开同刻变化后再导出');
}
