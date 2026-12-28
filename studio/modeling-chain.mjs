import {at,invert,unit} from './geometry.mjs';
import {driverValue,restBoneFrames} from './skeleton.mjs';
import {bearing,boneWorld} from './skeleton-transform.mjs';

const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);

export function chainFromRest(bones,{ids,points,parent=null}) {
  if(!Array.isArray(ids)||!ids.length||ids.some(id=>typeof id!=='string'||!id.trim())||new Set(ids).size!==ids.length)
    throw Error('新骨链需要每段一个互不重复的稳定 ID');
  if(!Array.isArray(points)||points.length!==ids.length+1||!points.every(point))
    throw Error('请在静止 SVG 中按顺序指定骨根、关节和末端');
  const {world}=restBoneFrames(bones);
  if(ids.some(id=>world.has(id)))throw Error('新骨链与现有骨骼 ID 重复');
  if(parent!==null&&!world.has(parent))throw Error('找不到骨链的运动父骨 '+parent);
  let frame=world.get(parent)??unit;
  return ids.map((id,i)=>{
    const inv=invert(frame),[x,y]=at(inv,points[i]),end=at(inv,points[i+1]);
    const direction=[end[0]-x,end[1]-y],length=Math.hypot(...direction);
    if(!Number.isFinite(length)||length<=1e-9)throw Error('相邻骨点重合或距离过小 '+id);
    const b={id,parent:i?ids[i-1]:parent,x,y,length,angle:bearing(direction)};
    frame=boneWorld(frame,frame,b);
    return b;
  });
}

export function targetFrame(constraint,report){
  const r=report.modeling?.ik?.[constraint.id],id=constraint.targetBone;
  if(!id)return;
  if(r?.targetBone===id)return r.targetFrame;
  return (report.modeling?.solvedBones??report.modeling?.bones)?.[id];
}

export function targetInRoot(rig,c,report){
  const frame=targetFrame(c,report);
  const p=frame?at(frame,c.target):c.target;
  return p.map((n,i)=>n+driverValue(c.drivers?.[i?'y':'x'],report.pose,rig.parameters));
}

// targetOf in the solver adds the parameter-driven offsets after projecting a target bone into the root SVG.
export function targetFromRoot(rig,constraint,root,report) {
  if(!point(root))throw Error('请在当前姿态指定有效的 IK 目标');
  const origin=root.map((n,i)=>n-driverValue(constraint.drivers?.[i?'y':'x'],report.pose,rig.parameters));
  if(!constraint.targetBone)return origin;
  const m=targetFrame(constraint,report);
  if(!m)throw Error('当前姿态缺少目标骨 '+constraint.targetBone);
  return at(invert(m),origin);
}
