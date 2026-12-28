import {checkCaptureRange} from './capture-timeline.mjs';
import {bakeIssue} from './interop-asset-bake-plan.mjs';
import {bonePlan,boneIssue} from './interop-asset-spine-bone-plan.mjs';
import {captureBones} from './interop-asset-spine-bone-clock.mjs';
import {boneKeys} from './interop-asset-spine-bone-keys.mjs';
import {proveBones} from './interop-asset-spine-bone-proof.mjs';

const reductionShare=.6;

export function bakeSpineBones(model,options,clock,slots,name){
  const {bake}=options,{boneTolerance=.01,fps=30}=bake;
  if(!Number.isFinite(boneTolerance)||boneTolerance<=0)
    throw bakeIssue('boneTolerance','骨轴允许误差需要正数','按画布单位设置，例如 0.01');
  try{checkCaptureRange(model,0,model.animation.duration,fps);}
  catch(e){throw bakeIssue('fps',e.message,'请指定大于 0 且不超过 240 的 fps');}
  const plan=bonePlan(model,bake,slots),{targets,direct}=plan;
  const report={boneTargets:targets.size,boneDirect:direct};
  const meta=model.interop?.['spine-4.2'];
  if(model.animation.clips?.some(c=>(meta?.clips?.find(e=>e.id===c.id)?.name??c.id)===name))
    throw boneIssue('合入主轴会替代已有片段 '+name,'请用 animation 指定尚未使用的新动作名');
  if(!targets.size)return {...plan,report,rows:[]};
  Object.assign(report,{fps,boneTolerance,boneChecks:0,boneMaxError:0,boneRawError:0,boneMatrixError:0,
    boneSnapped:0,boneMaxShift:0});
  const view=captureBones(model,plan,bake,clock,report);
  const rows=boneKeys(model,view.frames,targets,boneTolerance*reductionShare);
  report.boneKeys=rows.reduce((n,r)=>n+r.keys.length,0);
  report.boneSamples=view.frames.length;
  function check(data,losses){
    const take=data.animations[name];
    if(!take||[...targets].some(id=>!take.bones?.[id]))throw boneIssue('请求的骨键未完整写入','请检查所选骨的层级与控制轴');
    proveBones(model,plan,view,data,take,options.origin??meta?.origin??[0,0],clock,report);
    if(report.boneSliders)losses.unshift('所选骨姿态已按 '+report.boneSliders+
      ' 个滑块的实际选时取样，交互控制留在原工程，请核对局部键与主轴切换');
    if(report.bonePathCuts){
      const sample=view.frames.filter(f=>f.pathCut).slice(0,3).map(f=>f.pathCut+' '+f.time+' → '+f.encoded+' 秒');
      losses.unshift('按相邻单精度时刻保留 '+report.bonePathCuts+' 处路径急转，请核对 '+sample.join('、'));
    }
    if(report.boneSnapped){
      const shifted=report.boneSliders?report.boneShiftTarget+' '+report.boneSourceTime+' → '+report.boneSnappedTime+' 秒，':'';
      losses.unshift('单精度时钟对齐 '+report.boneSnapped+' 次骨切换，最大偏移 '+
        report.boneMaxShift+' 秒，'+shifted+'原时钟世界骨轴误差 '+report.boneRawError);
    }
    if(report.boneMaxError>1e-7)losses.unshift('局部骨轨按混合结果减键，抽检最大世界骨轴误差 '+report.boneMaxError+
      '，位置 '+report.boneTarget+' @ '+report.boneTime+' 秒');
  }
  return {...plan,report,rows,check};
}
