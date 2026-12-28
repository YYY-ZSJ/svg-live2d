// 角色手模和动作台共用绝对控制值。翻掌独立于平面腕角，五根手指分别控制。
export const fingers=['thumb','index','middle','ring','little']
// 原作者手势的拇指随四指张开，外展单列后仍保持原来的起点。
export const thumbFanRange=1.6
export const gestures=[
  ['自然舒展',{thumb:0.067,oppose:0.366,spread:0.153,index:0.043,middle:0.101,ring:0.119,little:0.145}],
  ['展开手掌',{thumb:0,oppose:0,spread:0.94,index:0.045,middle:0.062,ring:0.084,little:0.127}],
  ['轻轻握拳',{thumb:0.974,oppose:0.928,spread:0,index:0.935,middle:0.982,ring:1,little:1}],
  ['食指指向',{thumb:0.947,oppose:0.925,spread:0.05,index:0.026,middle:1,ring:0.985,little:0.967}],
  ['胜利手势',{thumb:0.8,oppose:0.95,spread:0.91,index:0.016,middle:0.045,ring:0.81,little:1}],
  ['竖起拇指',{thumb:0.02,oppose:0.04,spread:0.96,index:0.985,middle:1,ring:1,little:1}],
  ['虚握',{thumb:0.43,oppose:0.52,spread:0.39,index:0.31,middle:0.38,ring:0.42,little:0.52}],
  ['打电话',{thumb:0.062,oppose:0.02,spread:0.98,index:0.98,middle:1,ring:1,little:0.048}]
].map(([title,pose])=>[title,{...pose,thumbFan:pose.spread/thumbFanRange}])
export const turns=[-71,0,-171,70,-67]
export const palmLabels=['默认朝向','掌心朝镜头','手背朝镜头','上托侧掌','下压侧掌']
export const handLabels={palmTurn:'翻掌角度',palmTilt:'指向镜头',spread:'四指分开',thumbFan:'拇指外展',oppose:'拇指对掌',
  bendThumb:'拇指弯曲',bendIndex:'食指弯曲',bendMiddle:'中指弯曲',bendRing:'无名指弯曲',bendLittle:'小指弯曲'}
export const digitControls=['spread','thumbFan','oppose',...fingers]
const targets=['turn','tilt',...digitControls]
const keys=Object.keys(handLabels)
const rest={turn:turns[0],tilt:-6,...gestures[0][1]}
export const handChannels=Object.fromEntries(keys.map((key,i)=>{
  const max=[360,82][i]
  return [key,[handLabels[key],...(max?[-max,max,rest[targets[i]],'°']:[0,1,rest[targets[i]]])]]
}))
export function digits(values,side){
  const patch={}
  for(let i=0;i<keys.length;i++){
    const v=values[targets[i]]
    if(v!==undefined)patch[keys[i]+side]=v
  }
  return patch
}
export function handPose(pose,side){
  const local={wrist:pose['wrist'+side]??0}
  keys.forEach((key,i)=>{local[targets[i]]=pose[key+side]??rest[targets[i]]})
  if(pose['thumbFan'+side]===undefined)local.thumbFan=local.spread/thumbFanRange
  local.turn+=pose['foreRoll'+side]??0
  return local
}
// V19 只有手型，V20 起增加掌向。已经保存的逐指参数优先，避免导入后丢失微调。
export function expandHands(patch,base={}){
  const next={}
  for(const side of ['L','R']){
    const hand=patch['hand'+side],palm=patch['palm'+side]
    if(hand===undefined&&palm===undefined)continue
    const selected=Math.round(hand??base['hand'+side]??0)
    const face=Math.round(palm??base['palm'+side]??0)
    if(hand!==undefined)Object.assign(next,digits(gestures[selected]?.[1]??rest,side))
    if(patch['spread'+side]!==undefined&&patch['thumbFan'+side]===undefined){
      next['thumbFan'+side]=patch['spread'+side]/thumbFanRange
    }
    const current=base['palmTurn'+side]
    const automatic=!face&&(current===undefined||turns.slice(0,2).includes(current))
    if(palm!==undefined||automatic)next['palmTurn'+side]=turns[face||Number(selected>0)]
    if(hand!==undefined&&palm!==undefined)next['palmTilt'+side]=!selected&&!face?rest.tilt:0
  }
  return {...next,...patch}
}

export function namedGesture(pose){
  return gestures.findIndex(([,values])=>Object.entries(values).every(([k,v])=>Math.abs(v-pose[k])<.0005))
}
export function gesturePatch(i,side){
  // 扩充手势以逐指参数保存，通用编辑器回退到相近的旧稿手型。
  const slot=[0,1,2,3,3,2,0,1][i]
  return {['hand'+side]:slot,...digits(gestures[i][1],side)}
}
