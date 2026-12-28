import {knuckles} from '../手模/knuckles.mjs'
import {elbowPlane,armFrame} from './joint-form.mjs'
import {landmarkFrame} from './landmarks.mjs'
import {handMesh} from '../手模/surface.mjs'
import {handPose} from '../手模/controls.mjs'
import {rad,clamp,add} from '../手模/skeleton.mjs'
import {rotate,mul,rotation,ease} from './axes.mjs'
import {flexion} from './flexion.mjs'
import {proximal,palm,armPieces,humerus,radius} from './arm-mesh.mjs'

// 手在前臂末端的轴向转角。沿骨长分配角度，避免大角度时只扭动中间几排顶点。
function flesh({start,fore,distal,joint,turn},roll){
  const wrist=mul(distal,rotation(1,90))
  const relative=mul([-fore[0],-fore[1],-fore[2],fore[3]],wrist)
  // 翻掌是带圈数的输入，不在经过 180° 时改走反向短弧。
  const twist=2*Math.atan2(relative[1],relative[3])/rad+roll
  const form=landmarkFrame(start,fore,turn)
  const effort=ease((turn-9)/109)
  const bend=flexion(start,fore,joint,turn)
  return ([x,y,z])=>{
    const d=y-humerus
    // 桡骨围绕尺骨转动。骨干的自然弧度留在原位，减少翻掌时肌腹绕轴打圈。
    if(d>0){
      const t=clamp(d/(radius-67))
      const level=ease((d-20)/114)
      const cx=-3.6*(1-level),cz=-1.8*ease(1-Math.abs(d-85)/61)
      const [u,_,v]=rotate(rotation(1,twist*(t*.59+.41*ease(t))),[x-cx,0,z-cz])
      x=cx+u;z=cz+v
    }
    const arc=ease((z+11)/41)
    z+=arc*effort*3.1*ease(1-Math.abs(d)/44)
    z-=effort*ease((-z+4)/38)*(2.4*ease(1-Math.abs(d)/60))
    if(Math.abs(d)<58)[x,z]=form.elbow(x,d,z)
    return bend(x,d,z)
  }
}

export function armRig(pose,side){
  const frame=armFrame(pose,side,humerus,radius)
  const local=handPose(pose,side)
  // 掌心坐标正 Y 从拇指指向小指，与皮套手腕层的横轴相反。
  const relative={...local,tilt:clamp(local.tilt-frame.alpha,-70,75)}
  const hand=handMesh(palm,relative)
  const place=([along,x,z])=>add(frame.end,rotate(frame.distal,[-x,along,z]))
  return {frame,local,hand,place}
}
export function armModel(pose,side){
  const {frame,local,hand,place}=armRig(pose,side)
  const pieces=armPieces(flesh(frame,local.turn),hand.vertices.map(place),frame)
  pieces.body.plane=elbowPlane(frame)
  pieces.hand.knuckles=knuckles(hand,place)
  return {...pieces,joint:frame.joint,end:frame.end}
}
