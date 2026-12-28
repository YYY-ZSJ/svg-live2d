import {fields} from './ai-cues.mjs';
import {meshSkin,trialModel} from './ai-weights-plan.mjs';
import {compareMotion,motionSummary,rounded} from './ai-weights-motion.mjs';
import {inverseSurfaceMap,inverseTolerance} from './exposure-mesh.mjs';
import {at} from './geometry.mjs';
import {triangleArea} from './keyforms.mjs';
import {simpleDiskBoundary} from './mesh-bezier.mjs';

// A consistently oriented triangulated disk with a simple rim has one inverse.
// Other topologies (including holes) use the same full test as material picking.
function inverseCheck(mesh){
  const {triangles,vertices:source}=mesh,boundary=simpleDiskBoundary(mesh,inverseTolerance);
  function consistent(points){
    const [a,b,c]=triangles[0],sign=Math.sign(triangleArea(points[a],points[b],points[c]));
    return triangles.every(([i,j,k])=>{
      const area=triangleArea(points[i],points[j],points[k])*sign;
      return Number.isFinite(area)&&area>inverseTolerance;
    });
  }
  const disk=consistent(source)&&boundary(source);
  return state=>{
    const svg=state.points.map(p=>at(state.base,p));
    if(disk&&consistent(svg)&&boundary(svg))return;
    try{inverseSurfaceMap({triangles,source,svg});}
    catch(error){return error.faces?{faces:error.faces}:{reason:error.message};}
  };
}

// Only the edited sheet must remain invertible. Front and back sleeves can
// cover each other. A pre-existing bad interval may shrink over several edits.
export function jointReview(skin,known){
  const check=inverseCheck(skin.mesh),windows=[];
  let count=0,added=0,first,fresh,open;
  function inspect(rows,time,frame){
    const {state}=rows.find(r=>r.skin.id===skin.id);
    const visible=!state.hidden&&state.alpha!==0&&!state.plane?.edgeOn;
    const issue=visible&&!frame.folded[skin.target]?.length&&check(state);
    if(!issue){open=null;return;}
    count++;first??={time,...issue};
    if(!known){
      if(!open){open=[time,time];windows.push(open);}
      open[1]=time;
    }else if(!known.some(([a,b])=>time>=a&&time<=b)){
      added++;fresh??={time,...issue};
    }
  }
  function summary(strict){
    if(strict&&fresh){
      const why=fresh.faces?'同片的面 '+fresh.faces.join('、')+' 重叠或接触':fresh.reason;
      throw Object.assign(Error(skin.id+' 在 '+fresh.time+' 秒新增材料反算失败，'+why),
        {at:'weights.joint.span',hint:'请检查该时刻的弧弯和材料外轮廓，可增大 span 或缩小屈肘角度'});
    }
    if(count)return {inverse:{count,...first,...added&&{added},...fresh&&fresh.time!==first.time&&{fresh},
      ...windows.length&&{windows}}};
  }
  return {inspect,summary,windows};
}

// 只移动已有弧弯的切点。沿用原骨对、逐点权重、锁、固定点和面积保护。
export function planJoint(model,spec,times,strict){
  const {id,span}=fields(spec,['id','span'],'weights.joint');
  const skin=meshSkin(model,id),guard=skin.foldGuard,joint=guard?.joint;
  if(!joint)throw Error('蒙皮 '+skin.id+' 没有已绑定的弧弯关节');
  if(!Number.isFinite(span)||span<=0)throw Error('弧弯跨度 span 需要正数');
  if(span===joint.span)throw Error('弧弯跨度没有变化');
  const value={...skin,foldGuard:{...guard,joint:{...joint,span}}};
  const commands=[{op:'skin.set',value}],target=trialModel(model,commands);
  const prior=jointReview(skin),next=jointReview(value,prior.windows);
  const {before,after}=compareMotion(model,target,new Set([skin.id]),times,undefined,{before:prior.inspect,after:next.inspect});
  if(strict?after.unresolved:after.added){
    const {id,time,face}=after.first??after.worst;
    throw Error(id+' 在 '+time+' 秒的面 '+face+' 仍有折叠或面积不足，请调整弧弯跨度');
  }
  const summary=r=>({...motionSummary(r),minimum:Number.isFinite(r.minimum)?rounded(r.minimum):null});
  const report={id:skin.id,bone:joint.bone,span:[joint.span,span],
    before:{...summary(before),...prior.summary()},after:{...summary(after),...next.summary(strict)}};
  return {commands,target,report};
}
