import {armModel} from './v28/肢体/whole-arm.mjs'
import {kneePlane} from './v28/肢体/joint-form.mjs'
import {legPose} from './v28/肢体/leg-pose.mjs'
import {surface,legSurface} from './v28/肢体/sections.mjs'
import {camera,move,sub,dot} from './v28/肢体/axes.mjs'
import {gestures,digits} from './v28/手模/controls.mjs'
import {mannequin} from './v28/衣装/form.mjs'
import {volume} from './v28/衣装/contour.mjs'
import {torso} from './v28/衣装/torso.mjs'
import {bodice} from './v28/衣装/bodice.mjs'

export const views={
  knee:{title:'膝盖',modes:[['髌骨正面',0,12],['屈膝侧面',62,73],['膝窝',159,45]],control:'屈膝'},
  elbow:{title:'手肘',modes:[['肘窝',-22,24],['侧屈',-65,64],['肘尖',150,40]],control:'屈肘'},
  hand:{title:'指间关节',modes:[['手背',-171,1],['握拳',-46,2],['掌心',0,1]],control:'手势'},
  torso:{title:'躯干',modes:[['正面',0,0],['侧转',53,0],['背面',180,0]]},
  cloth:{title:'衣物遮挡',modes:[['正面',0,0],['侧转',43,0],['背面',180,0]]},
  flat:{title:'平面 SVG',modes:[['手臂',0,0],['指段',0,1],['蓝袖',0,2]]}
}
export const handNames=gestures.map(([name])=>name)

function pivot(part,yaw){
  const [o,...ends]=part.plane.axes
  const basis=ends.map(p=>sub(p,o)),rotate=camera(yaw,0)
  return move(part,p=>{
    const relative=sub(p,o)
    return rotate(basis.map(axis=>dot(relative,axis)))
  })
}
function handScene(yaw,gesture){
  const pose={armR:146,...digits({...gestures[gesture][1],turn:yaw,tilt:0},'R')}
  const {hand,body,end}=armModel(pose,'R')
  const parts=[{...body,plane:null},hand].map(m=>move(m,p=>sub(p,end)))
  let low=Infinity,left=Infinity,right=-Infinity
  for(const [x,y] of parts[1].vertices){
    low=Math.min(low,y);left=Math.min(left,x);right=Math.max(right,x)
  }
  const height=52-low,width=Math.max(right-left+28,height*.7)
  return {parts,box:[(left+right-width)*.5,low-14,width,height],joined:true}
}
function jointScene(type,yaw,bend){
  if(type==='knee'){
    const leg=legPose('R',{liftR:bend*1.9,shoeR:1})
    const part=surface(legSurface(leg,7).slice(0,-4),'膝')
    part.plane=kneePlane(leg)
    return {parts:[pivot(part,yaw)],box:[-94,-125,188,250]}
  }
  const {body}=armModel({armR:0,elbowR:bend*1.15,depthR:.1},'R')
  return {parts:[pivot(body,yaw)],box:[-84,-103,168,206],joined:true}
}
export function scene(type,yaw,pose){
  if(type==='hand')return handScene(yaw,pose)
  if(type==='knee'||type==='elbow')return jointScene(type,yaw,pose)
  if(type!=='torso'&&type!=='cloth')throw new Error('未知网格 '+type)
  const meshes=type==='cloth'?[mannequin(),...bodice()]:[torso()]
  if(type==='cloth')meshes[0].tint=meshes[0].vertices.map(p=>volume(...p))
  const box=type==='cloth'?[-159,303,318,338]:[-158,303,316,471]
  return {parts:meshes.map(m=>move(m,camera(yaw,0))),box}
}
