import {norm,cross,add,rad} from '../手模/skeleton.mjs'
import {unitTo,ease,rotate,around,sub} from './axes.mjs'

// 从上下两段骨轴和原始方向确定特写机位。伸直时逐渐转回原始方向。
function frame({joint,end},ref,knee){
  const u=norm(joint),v=unitTo(joint,end),y=norm(add(u,v))
  const fold=sub(knee?u:v,knee?v:u)
  const bend=ease(Math.hypot(...fold)/1.58)
  const guide=rotate(ref,[0,0,1])
  const front=add(guide,fold,bend*3)
  const x=norm(cross(y,front)),z=cross(x,y)
  return {axes:[joint,...[x,y,z].map(a=>add(joint,a))]}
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
