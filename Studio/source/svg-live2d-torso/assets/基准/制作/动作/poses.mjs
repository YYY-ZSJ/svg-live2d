import {neutral,eachSide,facing} from './joints.mjs'
import {expandHands} from '../手模/controls.mjs'
export function mirrorPose(pose){
  const result={}
  for(const [key,value] of Object.entries(pose)){
    if(/[LR]$/.test(key))result[key.slice(0,-1)+(key.endsWith('L')?'R':'L')]=value
    else result[key]=['waist','hipX','hipRoll','twist','pelvis','sway'].includes(key)?-value:value
  }
  return result
}
function pair(pose){
  return Object.fromEntries(eachSide.flatMap(s=>Object.entries(pose).map(([k,v])=>[k+s,v])))
}
const soft={armL:-3,elbowL:-8,wristL:5}
const wave={...soft,armDepthR:16,armRollR:13,toeYawL:13,armR:35,elbowR:104,wristR:8,handR:1,palmR:facing.front,palmTiltR:8,depthR:.18,shrugR:.43,
  waist:-4,hipX:36,hipRoll:3.5,stepL:64,stepR:15,kneeL:6}
const offer={armDepthL:24,armRollL:25,armDepthR:18,armRollR:-16,toeYawL:29,toeYawR:8,armL:30,elbowL:31,wristL:-2,palmL:facing.up,palmTiltL:9,shrugL:-.4,
  armR:15,elbowR:-141,wristR:-11,palmR:facing.back,depthR:.65,waist:-6,hipX:-29,stepL:102,stepR:80,hipRoll:2}
const show={armDepthL:19,armDepthR:14,armRollR:29,toeYawR:19,armR:48,elbowR:8,wristR:1,handR:3,palmR:facing.up,palmTiltR:9,shrugR:.3,armL:44,elbowL:-121,wristL:6,depthL:.91,handL:2,palmL:facing.back,
  waist:5,hipX:15,stepR:101,stepL:37,kneeR:-6,hipRoll:-3}
const fist={...pair({armDepth:22,armRoll:-14,thighTurn:6,toeYaw:9,arm:10,elbow:120,hand:2,palm:facing.front,palmTilt:14,depth:.91,wrist:6,step:58,knee:6}),waist:-4,hipRoll:2,hipX:15}
const cheer={...pair({armDepth:13,armRoll:34,toeYaw:13,arm:88,elbow:35,wrist:4,hand:1,palm:facing.front,shrug:.78,step:116}),hipY:-13,hipRoll:2,waist:-2}
const wide={...pair({armDepth:6,armRoll:36,toeYaw:16,arm:51,elbow:5,wrist:-6,palm:facing.up,hand:1,step:107,shrug:.35}),hipY:16,hipRoll:-1,waist:1}
const fold={armDepthL:44,armDepthR:38,armRollL:-19,armRollR:-21,armL:20,elbowL:-159,wristL:18,palmL:facing.back,depthL:.15,armR:15,elbowR:-147,wristR:-7,palmR:facing.back,depthR:.32,
  waist:4,hipX:-38,hipRoll:-5,stepL:15,stepR:58,kneeR:-13}
const heart={armDepthR:26,armRollR:-14,toeYawL:11,armL:-4,elbowL:-12,wristL:5,armR:21,elbowR:-151,wristR:-38,palmR:facing.back,depthR:.72,shrugR:.16,
  waist:-4,hipX:19,stepL:43,kneeL:-9,hipRoll:3}
const salute={armDepthR:29,armRollR:26,toeYawL:12,armL:-8,elbowL:-10,wristL:2,armR:66,elbowR:90,depthR:.75,wristR:43,palmR:facing.front,shrugR:.52,waist:-4,
  hipX:-24,stepL:48,stepR:53,hipRoll:-3.2}
const bow={...pair({armDepth:24,armRoll:-27,arm:8,elbow:-75,wrist:1,depth:.38,shrug:-.22,palm:facing.back}),elbowR:-77,wristR:8,
  hipY:42,bow:.94,stepL:19,stepR:19,kneeL:-10,kneeR:-10}
const sway={armDepthL:12,armRollL:43,toeYawR:29,toeYawL:11,armL:88,elbowL:67,wristL:14,palmL:facing.down,palmR:facing.down,depthL:.25,shrugL:.85,armR:-6,elbowR:-12,wristR:3,shrugR:-.68,
  waist:14,hipX:-59,hipRoll:-4,stepL:138,stepR:139,kneeR:22}
const reach={...wide,...pair({hand:0,palm:facing.down,wrist:-5})}
const squat={...pair({armDepth:25,armRoll:-19,thighTurn:10,toeYaw:25,arm:28,elbow:18,wrist:-12,palm:facing.down,depth:.14,step:114,knee:30}),hipY:154,bow:.33}
const balance={armDepthR:28,armRollR:31,armRollL:19,strideR:77,thighTurnR:27,toeYawR:33,toePitchR:-19,toeYawL:10,...pair({hand:1,palm:facing.down,wrist:-12}),armL:47,elbowL:13,armR:33,elbowR:22,waist:6,
  hipX:-57,stepL:35,stepR:112,kneeR:43,liftR:235,ankleR:29,hipRoll:-6.4,hipY:8}
export const guard=expandHands({handL:0,palmL:facing.down,handR:2,palmR:facing.front})
const kneeGuard={...balance,...guard}
const kick={armDepthR:31,armRollR:22,armRollL:-14,strideR:196,thighTurnR:24,toeYawR:53,toePitchR:-7,toeYawL:14,...guard,armL:42,elbowL:10,wristL:-14,armR:13,elbowR:87,wristR:11,depthR:.37,
  waist:-9.5,hipX:-63,stepL:52,stepR:315,kneeR:36,liftR:245,ankleR:19,hipRoll:-6.5,hipY:20}
const loose=pair({hand:2,palm:facing.back,palmTilt:17})
const pass={...loose,...pair({arm:0,elbow:9,step:29}),hipY:26}
const march={armDepthL:29,armDepthR:-13,armRollL:22,armRollR:-11,strideL:-40,strideR:183,thighTurnR:10,toePitchR:13,toeYawR:18,...loose,armL:-12,elbowL:38,wristL:-19,depthL:.56,armR:14,elbowR:-6,wristR:-8,
  waist:2.2,hipX:-33,hipY:5,stepL:29,stepR:26,kneeR:21,liftR:139,ankleR:-4,hipRoll:-3.7}
const step={armDepthL:17,armDepthR:21,strideR:-142,thighTurnR:17,toePitchR:-25,toeYawR:24,armL:17,elbowL:102,wristL:34,handL:1,palmL:facing.front,depthL:.36,armR:65,elbowR:20,wristR:-22,palmR:facing.down,
  hipX:-72,hipY:-21,stepL:54,stepR:164,liftR:176,kneeR:-27,ankleR:31,waist:7,hipRoll:-6.5}
const gather={...pair({arm:2,elbow:-37,wrist:0,palm:facing.down,depth:.44,step:45}),hipY:42,bow:.13}
const shift=(base,other)=>({...base,...other})
const end=(title,id,duration,...beats)=>({title,id,duration,beats:beats.map(([at,p])=>[at,{...neutral,...expandHands(p)}])})

// 每项的首拍都是能单独使用的造型。后续节拍保留动作前的蓄力和收势。
// 模型台的双臂对称示范，两侧使用相同的屈伸范围，方便换手检查。
const bendBoth=angle=>pair({arm:35,armDepth:16,armRoll:13,elbow:angle,wrist:8,hand:1,
  palm:facing.front,palmTilt:8,depth:.18,shrug:.43})
export const elbowDemo=end('屈肘往复','flex',4,[0,bendBoth(104)],[.46,bendBoth(116)],[2.16,bendBoth(-8)],
  [3.56,bendBoth(87)])
export const shortcuts='qwertyuiasdgjklv'
export const actions=[
  end('挥手','wave',2.72,[0,wave],[.38,shift(wave,{armR:40,elbowR:103,wristR:18,hipX:30,waist:-7})],
    [.78,shift(wave,{armR:31,elbowR:103,wristR:-18,waist:-4})],[1.2,shift(wave,{armR:39,elbowR:106,wristR:20,shrugR:.57})],
    [1.63,shift(wave,{armR:29,elbowR:104,wristR:-16,hipX:39,waist:-2})],[2.21,shift(wave,{armR:34,elbowR:104,wristR:5,shrugR:.13})]),
  end('介绍','offer',3.8,[0,offer],[1.24,shift(offer,{elbowL:43,wristL:-11,waist:-8,hipY:8})],
    [2.74,shift(offer,{armL:18,elbowL:19,waist:-1,hipX:-12,wristL:5})]),
  end('指向','point',3.35,[0,show],[.62,shift(show,{armR:57,waist:7,wristR:-3})],
    [1.93,shift(show,{armR:29,elbowR:21,wristR:-11,depthR:.36,waist:1,hipX:-17})],
    [2.53,shift(show,{armR:45,elbowR:18,wristR:2,waist:6})]),
  end('加油','fists',1.9,[0,fist],[.43,shift(fist,{elbowR:110,elbowL:106,hipY:42,waist:-1})],
    [.94,mirrorPose(fist)],[1.39,shift(fist,{elbowR:102,elbowL:110,hipY:38,waist:2})]),
  end('欢呼','cheer',2.54,[0,cheer],[.54,shift(cheer,{armL:70,armR:72,elbowR:49,elbowL:46,hipY:13})],
    [1.04,shift(cheer,{armR:98,armL:101,hipY:-24,waist:2})],
    [1.98,shift(cheer,{armL:43,armR:46,elbowL:71,elbowR:74,depthL:.37,depthR:.37,hipY:67,bow:.14})]),
  end('展臂','wide',4.2,[0,wide],[1.46,shift(wide,{armL:62,armR:64,wristL:-6,wristR:-10,hipY:0})],
    [2.96,shift(wide,{armL:32,armR:30,elbowL:18,elbowR:19,hipY:26,bow:.17})]),
  end('抱臂','fold',4.4,[0,fold],[2.27,shift(fold,{waist:-4,hipRoll:2,hipX:28,armR:17,armL:19,shrugL:.32})]),
  end('抚胸','heart',3.7,[0,heart],[1.38,shift(heart,{bow:.21,hipY:8,elbowR:-145,armR:24})],
    [2.84,shift(heart,{waist:-2,armR:20,elbowR:-153,hipX:28})]),
  end('敬礼','salute',3.6,[0,salute],[1.75,shift(salute,{armR:64,elbowR:93,hipY:14,waist:-6})],
    [2.65,shift(salute,{armR:69,elbowR:83,depthR:.66,wristR:45})]),
  end('鞠躬','bow',3.96,[0,bow],[.56,shift(bow,{bow:1,hipY:53})],
    [1.88,shift(bow,{bow:0,hipY:0,elbowR:-75,elbowL:-74})],[2.7,shift(bow,{bow:.04,hipY:3})]),
  end('侧伸','sway',5.4,[0,sway],[1.36,reach],[2.74,mirrorPose(sway)],[4.1,reach]),
  end('屈膝','squat',3.22,[0,squat],[.46,shift(squat,{hipY:167})],[1.58,{...pair({arm:10,elbow:-3,step:114,palm:facing.down})}],
    [2.23,{...pair({arm:11,elbow:-2,step:114,palm:facing.down}),hipY:3}]),
  end('提膝','balance',3.8,[0,balance],[1.4,shift(balance,{hipRoll:-5,waist:3,liftR:186,kneeR:24,toeYawR:12,toePitchR:7})],
    [2.54,shift(balance,{waist:7,hipX:-61,liftR:253,ankleR:34,toeYawR:46,toePitchR:-22})]),
  end('侧踢','kick',2.68,[0,kick],[.42,shift(kick,{liftR:289,kneeR:4,stepR:353,strideR:300,toePitchR:9,thighTurnR:12})],
    [1.05,kneeGuard],[1.68,{...guard,...pair({arm:9,elbow:3,step:52}),hipY:13}],[2.25,shift(kneeGuard,{liftR:130,hipY:32})]),
  end('踏步','march',1.45,[0,march],[.35,pass],[.73,mirrorPose(march)],[1.08,pass]),
  end('星步','dance',3.12,[0,step],[.37,shift(step,{hipY:-10,elbowL:92,wristL:4,liftR:126})],[.82,gather],
    [1.56,mirrorPose(step)],[1.96,mirrorPose(shift(step,{hipY:-12,elbowL:91,liftR:128,wristL:5}))],[2.38,gather])
]
export const actionById=new Map(actions.map(a=>[a.id,a]))
