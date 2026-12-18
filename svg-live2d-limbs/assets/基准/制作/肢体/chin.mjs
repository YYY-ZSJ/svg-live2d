import {upper,lower,limit,degrees,radians,shorten,bodyChannels,orient,shoulder,cuffFollow} from '../动作/joints.mjs'
import {upperSpan,foreLength} from './arm.mjs'
import {ease} from './axes.mjs'

// 手指放松，食指靠面颊，后三指依次向掌心收。角度均用画面左侧的手腕坐标。
const cheek={armL:12,armDepthL:35,shrugL:.18,armRollL:0,foreRollL:0,
  palmTurnL:-213,palmTiltL:16,spreadL:.043,thumbFanL:.17,opposeL:.63,
  bendThumbL:.36,bendIndexL:.25,bendMiddleL:.44,bendRingL:.48,bendLittleL:.51}
const span=upperSpan(cheek,'L'),axis=radians(upper.angle+cheek.armL)
const x=orient('L',shoulder[0])+3*cheek.shrugL-span*Math.sin(axis)
const y=shoulder[1]-17*cheek.shrugL+span*Math.cos(axis)

// 下巴在肩坐标系内的位移取自原稿的转头、抬头和鞠躬关键形。
// 保持肘点，反求前臂投影和腕角。碰到极限时允许指尖离开面颊。
function contact({yaw,pitch,roll,turn,bow,cuffs}){
  const dx=334+1.45*yaw+.25*roll+2*turn-x
  const dy=437-1.26*pitch-5*turn+35*bow-y
  const angle=180+degrees(Math.atan2(dx,-dy))
  const fore=lower.angle+cheek.armL
  const [,low,high]=bodyChannels.elbowL
  const elbowL=limit(angle-fore,low,high)
  const depthL=limit((1-Math.hypot(dx,dy)/foreLength)/shorten,0,1)
  const wristL=223-(fore+elbowL)-cuffFollow*cuffs
  return {...cheek,elbowL,depthL,wristL}
}

export function chinPose(input,rest){
  if(!(input.think??rest.think))return input
  const pose={...rest,...input}
  const t=ease(pose.think),lift=4*t*(1-t)
  const result={...input}
  for(const [key,v] of Object.entries(contact(pose)))result[key]=pose[key]+(v-pose[key])*t
  // 抬手中途先向镜头探出，肘尖略向内收，使手腕沿弧线回到脸旁。
  // 每一项是运动中弧相对两端直线插值的偏移量。
  const arc={armL:-37,armDepthL:6,elbowL:18,wristL:36,palmTurnL:-24,
    bendMiddleL:.12,bendRingL:.12,bendLittleL:.12}
  for(const [key,offset] of Object.entries(arc)){
    const [,lo,hi]=bodyChannels[key]
    result[key]=limit(result[key]+offset*lift,lo,hi)
  }
  result.depthL+=(1-result.depthL)*lift
  result.palmTiltL+=(48-result.palmTiltL)*lift
  return result
}
