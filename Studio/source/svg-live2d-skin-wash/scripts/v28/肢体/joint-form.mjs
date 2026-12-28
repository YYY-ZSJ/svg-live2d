import {norm,cross,add,rad,clamp} from '../手模/skeleton.mjs'
import {unitTo,ease,rotate,around,sub,mul,rotation,dot,down} from './axes.mjs'
import {upper,lower,shorten} from '../动作/joints.mjs'

const right=[1,0,0]
export function armFrame(pose,side,humerus,radius,arm=pose['arm'+side]??0){
  const read=k=>pose[k+side]??0
  const root=mul(rotation(2,-upper.angle-arm),rotation(0,read('armDepth')))
  const alpha=Math.acos(1-shorten*read('depth'))/rad
  const distal=mul(rotation(2,-lower.angle-arm-read('elbow')),rotation(0,alpha))
  const u=rotate(root,down),v=rotate(distal,down)
  const joint=u.map(x=>x*humerus),end=add(joint,v,radius)
  const turn=Math.acos(clamp(dot(u,v),-1,1))/rad
  // 只用弯曲的侧向分量引导肌腹转向。接近伸直时，不能由一条接近零的投影决定正反面。
  const flex=dot(v,rotate(root,right))
  const aim=78*flex+read('armRoll')*(1-.73*ease(turn/47))
  const start=mul(root,rotation(1,aim))
  const swing=norm([...cross(u,v),1+dot(u,v)])
  const fore=mul(swing,start)
  return {start,fore,distal,joint,end,turn,alpha}
}
// 从上下两段骨轴和原始方向确定特写机位。伸直时逐渐转回原始方向。
function frame({joint,end},ref,knee){
  const u=norm(joint),v=unitTo(joint,end),y=norm(add(u,v))
  const fold=sub(knee?u:v,knee?v:u)
  const bend=ease(Math.hypot(...fold)/1.58)
  const guide=rotate(ref,[0,0,1])
  const front=add(guide,fold,bend*3)
  const x=norm(cross(y,front)),z=cross(x,y)
  const stretch=2/Math.max(.72,Math.hypot(...add(u,v)))
  return {kind:knee?'knee':'elbow',bend,stretch,axes:[joint,...[x,y,z].map(a=>add(joint,a))]}
}
export const elbowPlane=arm=>frame(arm,arm.start,false)
export const kneePlane=leg=>frame(leg,around(norm(leg.joint),leg.turn/rad),true)

// 斜看关节，避免前臂或小腿挡住折面。只换相机，不改姿态和分件导出。
const sights={elbow:144,inside:-53,kneecap:-4,hollow:146}
export function jointCamera(plane,focus){
  if(!plane||!Object.hasOwn(sights,focus))return
  const [p,u,,w]=plane.axes,angle=sights[focus]*rad
  const c=Math.cos(angle),s=Math.sin(angle)
  const [x,y,z]=p.map((o,i)=>c*(w[i]-o)+s*(u[i]-o))
  return {yaw:Math.atan2(-x,z)/rad,pitch:Math.atan2(y,Math.hypot(x,z))/rad}
}
