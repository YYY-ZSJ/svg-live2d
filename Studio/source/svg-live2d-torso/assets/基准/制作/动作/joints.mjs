import {gestures,palmLabels,handChannels} from '../手模/controls.mjs'

// 全部坐标按母版，L/R 始终按画面方向。中心支点与手脚摆位共同使用。
export const center=465, beltY=632
export const eachSide=['L','R']
export const mirror=side=>side==='L'?-1:1
export const orient=(side,x)=>center+mirror(side)*(x-center)
export const degrees=radians=>radians*180/Math.PI
export const radians=degrees=>degrees*Math.PI/180
export const limit=(x,min,max)=>Math.max(min,Math.min(max,x))
export const shoulder=[554,447], elbow=[614,590], wrist=[755,800]
const axis=([x,y],[u,v])=>({length:Math.hypot(u-x,v-y),angle:degrees(Math.atan2(u-x,v-y))})
export const upper=axis(shoulder,elbow),lower=axis(elbow,wrist)
export const shorten=.42
export const foot={L:[438,1556],R:[488,1574]}
export const knee={L:[425,1128],R:[504,1130]}
export const sockets={L:[406,798],R:[524,798]}
export const handKeys=['relax','spread','fist','point']
export const palmKeys=['auto','front','back','up','down']
export const facing=Object.fromEntries(palmKeys.map((k,i)=>[k,i]))
export const handChoices=gestures.slice(0,handKeys.length).map(([name])=>name)
export const palmChoices=palmLabels
export const cuffFollow=1.3
export const clothChannels={
  twist:['胸廓 · 左右转向',-24,24,0,'°'],
  pelvis:['骨盆 · 左右转向',-14,14,0,'°'],
  sway:['裙摆 · 左右送摆',-1,1,0],
  trainLift:['后披帛 · 扬起',0,1,0]
}
export const bodyChannels={
  ...clothChannels,
  hipX:['胯部 · 左右移重心',-120,120,0],
  hipY:['胯部 · 起身与下蹲',-60,175,0],
  waist:['腰部 · 侧弯',-20,20,0,'°'],
  bow:['上身 · 鞠躬',0,1,0],
  hipRoll:['胯部 · 高低',-9,9,0,'°']
}
export const limbChannels={
  armDepth:['上臂 · 前伸与后收',-45,68,0,'°'],
  armRoll:['上臂 · 内旋与外旋',-85,85,0,'°'],
  foreRoll:['前臂 · 旋前与旋后',-95,95,0,'°'],
  stride:['腿 · 前后迈步',-320,350,0],
  thighTurn:['大腿 · 内旋与外旋',-58,58,0,'°'],
  toeYaw:['足部 · 脚尖内外转',-102,110,0,'°'],
  toePitch:['足部 · 绷脚与勾脚',-38,45,0,'°'],
  shoe:['足部 · 赤足或穿靴',0,1,1]
}
const perSide={
  ...limbChannels,
  shrug:['肩 · 提肩',-1,1,0],
  arm:['臂 · 开合',-52,136,0,'°'],
  elbow:['肘 · 内收与上举',-162,162,0,'°'],
  depth:['前臂 · 向前探',0,1,0],
  wrist:['腕 · 翻转',-64,64,0,'°'],
  hand:['手 · '+handChoices.join(' / '),0,handKeys.length-1,0],
  palm:['掌面 · '+palmChoices.join(' / '),0,palmKeys.length-1,0],
  ...handChannels,
  step:['腿 · 并拢与侧迈',-175,355,0],
  lift:['腿 · 提膝抬脚',0,300,0],
  knee:['膝 · 朝向',-102,140,0],
  ankle:['踝 · 脚尖摆动',-36,38,0,'°']
}
for(const side of eachSide){
  for(const [name,[label,...range]] of Object.entries(perSide))
    bodyChannels[name+side]=[(side==='L'?'左':'右')+label,...range]
}
export const bodyKeys=Object.keys(bodyChannels)
export const neutral=Object.fromEntries(bodyKeys.map(k=>[k,bodyChannels[k][3]]))

// 从髋部到踝点使用同一套权重。靴口与小腿共用截面，在前后层之间包住小腿。
export function legWeights(side,y){
  const top=sockets[side][1],mid=knee[side][1],bottom=foot[side][1]
  const t=limit((y-top)/(bottom-top),0,1)
  // 大腿和小腿保持各自的方向，弯曲集中在膝部附近。
  const gap=Math.abs(y-mid),part=y<mid?mid-top:bottom-mid
  const radius=65
  const weight=gap<radius?gap*gap/(2*radius):gap-radius/2
  const w=Math.max(0,1-weight/(part-radius/2))
  const height=limit((y-top)/(bottom-119-top),0,1)
  return [t,w,height]
}
export function travel(side,sign){
  return {
    hipX:(v,t)=>[v*(1-t),0],
    hipY:(v,t,w,h)=>[sign*v*w*.27,v*(1-h)],
    ['step'+side]:(v,t)=>[sign*t*v,0],
    ['lift'+side]:(v,t,w,h)=>[sign*v*w*.075,-v*(h+.08*w)],
    ['knee'+side]:(v,t,w)=>[sign*v*w,0],
    hipRoll:(v,t)=>[0,sign*v*(1-t)]
  }
}
