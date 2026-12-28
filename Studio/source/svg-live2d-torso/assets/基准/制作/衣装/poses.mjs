import {neutral} from '../动作/joints.mjs'
import {actionById,mirrorPose} from '../动作/poses.mjs'
import {score} from '../动作/score.mjs'

const key=(name,at=0)=>score(actionById.get(name)).at(at)
const turn={...neutral,twist:22,pelvis:-10,hipRoll:-4,waist:6,hipX:-31,stepR:38,
  shrugR:-.32,shrugL:.37,armL:9,armR:18,elbowR:-19,sway:.39,trainLift:.12}
// 设定稿的自然站姿。手臂在胸廓后方略向外展开，掌仍保持侧放。
export const standing={...neutral,stepL:16,stepR:20,toeYawL:5,toeYawR:5,
  armDepthL:-13,armDepthR:-13,elbowL:3,elbowR:3,
  wristL:14,wristR:14,palmTiltL:-16,palmTiltR:-16,palmTurnL:-63,palmTurnR:-63}
export const fittings=[
  ['rest','自然站立',standing],
  ['left','向左回身',mirrorPose(turn)],
  ['right','向右回身',turn],
  ['wave','挥手',{...key('wave'),armL:18,elbowL:-4,armDepthL:13,twist:-9,pelvis:6,sway:-.33}],
  ['offer','侧身介绍',{...key('offer',1.24),armR:32,elbowR:-117,armDepthR:54,depthR:.89,twist:-17,pelvis:6,sway:-.51,trainLift:.24}],
  ['wide','展臂',{...key('wide',1.46),twist:9,pelvis:-6,sway:.31,trainLift:.42}],
  ['sway','侧伸',{...key('sway'),armR:18,elbowR:-5,armDepthR:12,twist:-8,pelvis:6,sway:-.49,trainLift:.18}],
  ['bow','鞠躬',{...key('bow',.56),armL:18,armR:18,armDepthL:34,armDepthR:34,depthL:.62,depthR:.62,elbowL:-49,elbowR:-50,trainLift:.28}],
  ['squat','屈膝',{...key('squat',.46),trainLift:.39}],
  ['balance','提膝',{...key('balance',1.4),twist:10,pelvis:-7,sway:.15,trainLift:.3}],
  ['kick','侧踢',{...key('kick',.42),twist:12,pelvis:-6,sway:-.27,trainLift:.61}],
  ['cheer','举臂',{...key('cheer',.54),sway:.52,trainLift:.45}],
  ['dance','星步扬摆',{...key('dance'),twist:18,pelvis:-10,sway:.91,trainLift:.92}]
].map(([id,label,pose])=>({id,label,pose}))

// 动画、可调样衣台和图册各自读取同一份姿势表。
export const fittingById=Object.fromEntries(fittings.map(f=>[f.id,f]))
