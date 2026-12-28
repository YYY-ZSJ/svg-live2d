import {armRig} from '../肢体/whole-arm.mjs'
import {palm} from '../肢体/arm-mesh.mjs'
import {rotate,sub} from '../肢体/axes.mjs'

const digits=['拇指','食指','中指','无名指','小指']
export function armBones(pose,side){
  const {frame,hand,place}=armRig(pose,side)
  const align=([x,y,z])=>[side==='L'?-x:x,y,z]
  const tip=p=>align(place(hand.project(p)))
  const elbow=align(frame.joint),wrist=align(frame.end)
  const roots=[0,0,0]
  const normal=sub(tip([40,0,20]),tip([40,0,0]))
  const bones=[
    ['上臂',-1,roots,elbow,align(rotate(frame.start,[0,0,1]))],
    ['前臂',0,elbow,wrist,align(rotate(frame.fore,[0,0,1]))],
    ['腕掌',1,wrist,tip([32,0,0]),normal]
  ]
  palm.bases.forEach((base,i)=>{
    bones.push([digits[i+1]+'掌骨',2,tip(base),tip(hand.bones[i+1].joints[0]),normal])
  })
  hand.bones.forEach(({joints,nails},i)=>{
    for(let j=0;j<3;j++){
      const start=joints[j],head=tip(start),tail=tip(joints[j+1])
      const up=sub(tip(start.map((v,k)=>v+10*nails[j][k])),head)
      const parent=j?bones.length-1:i+2
      bones.push([digits[i]+'.0'+(j+1),parent,head,tail,up])
    }
  })
  return bones
}

export function legBones({bones:[a,b,c,tip],skin:[,foot]}){
  const roll=sub(foot.vertices[foot.rim[0]],foot.vertices[foot.rim[10]])
  return [['大腿',-1,a,b,[0,0,1]],['小腿',0,b,c,[0,0,1]],['脚踝',1,c,tip,roll]]
}
