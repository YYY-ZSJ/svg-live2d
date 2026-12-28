// 同一姿态产生一份可序列化的 SVG 几何。离线 Studio 同步求解，跟随页可将相同计算送至工作线程。
import template from '../手模/shape.json' with {type:'json'}
import {projector,paths} from '../手模/render.mjs'
import {handPose} from '../手模/controls.mjs'
import {shorten,cuffFollow,lower,mirror} from '../动作/joints.mjs'
import {armCut,foreModel,foreLength,joinArm} from './arm.mjs'
import {legModel,legPaths} from './leg.mjs'
import {vectorize} from './vector.mjs'

const lowerKeys=['step','lift','knee','thighTurn','stride','toeYaw','toePitch','shoe','ankle']
function legKey(pose,side){
  return [pose.hipX,pose.hipY,pose.hipRoll,...lowerKeys.map(k=>pose[k+side])].join(',')
}

export function legProjection(side){
  const draw=vectorize(1.5)
  let geometry
  return pose=>{
    const key=legKey(pose,side)
    if(key!==geometry?.key){
      const model=legModel(pose,side)
      const {bare,end,joint}=model.solve
      geometry={key,bare,depth:end[2]+joint[2]*.45,paths:legPaths(model,draw)}
    }
    return geometry
  }
}

// 同一帧左右手共用投影结果。待机、眼动、肩肘动作无需反复计算相同的手。
export function handProjector(limbs){
  const render=projector(template,2,limbs?armCut:undefined),cache=new Map()
  return local=>{
    const key=Object.values(local).join(',')
    if(!cache.has(key)){
      if(cache.size>=32)cache.delete(cache.keys().next().value)
      cache.set(key,render(local))
    }
    return cache.get(key)
  }
}

function handShape(pose,side,project){
  if(pose.handModel<.5)return null
  const local=handPose(pose,side)
  local.wrist-=mirror(side)*pose.cuffs*cuffFollow
  const contour=project(local)
  const full=pose['armRoll'+side]!==undefined
  const length=(full?foreLength:lower.length)*(1-shorten*pose['depth'+side])
  const d=paths(contour,length)
  if(full)d.skin=joinArm(foreModel(pose,side,local.turn),contour)
  return d
}

export function armProjection(side,project=handProjector(true)){
  return pose=>({hand:handShape(pose,side,project)})
}
