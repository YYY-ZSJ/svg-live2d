import {proportions} from './proportions.mjs'
import {gestures,digitControls,handPose,handChannels} from './controls.mjs'

// 文件面向使用者，使用角色自己的左右。内部 L/R 固定为正面绑定时的画面左右。
export const roles={L:'right',R:'left'}
export const limits={turn:handChannels.palmTurn[2],tilt:handChannels.palmTilt[2],wrist:64}
function fields(input,keys,name){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error(name+' 应为对象')
  for(const key of Object.keys(input))if(!keys.includes(key))throw Error(name+' 有未知字段 '+key)
}

function poseOf(input,role){
  fields(input,['gesture',...Object.keys(limits),...digitControls],role)
  const {gesture,...overrides}=input
  const preset=gesture===undefined?undefined:gestures.find(([name])=>name===gesture)
  if(gesture!==undefined&&!preset)throw Error(role+' 的手势不存在，请使用 '+gestures.map(([s])=>s).join('、'))
  for(const [key,n] of Object.entries(overrides)){
    const angle=limits[key]
    const min=angle?-angle:0,max=angle??1
    if(!Number.isFinite(n)||n<min||n>max)throw Error(role+'.'+key+' 应为 '+min+' 至 '+max+' 的数')
  }
  const local=handPose({},'R')
  if(preset)Object.assign(local,{turn:0,tilt:0,wrist:0},preset[1])
  return Object.assign(local,overrides)
}

const tuple=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite)
function layoutOf(input){
  fields(input,['viewBox','right','left'],'layout')
  if(!tuple(input.viewBox,4)||input.viewBox[2]<=0||input.viewBox[3]<=0)throw Error('layout.viewBox 需要 x、y、正宽、正高')
  for(const role of Object.values(roles)){
    const anchor=input[role]
    fields(anchor,['elbow','wrist','scale'],'layout.'+role)
    if(!tuple(anchor.elbow,2)||!tuple(anchor.wrist,2)||!Number.isFinite(anchor.scale)||anchor.scale<=0)
      throw Error('layout.'+role+' 需要肘点 elbow、腕点 wrist 及正的等比缩放 scale')
  }
  return input
}

export function decode(input){
  fields(input,['right','left','layout','shape'],'双手配置')
  const poses={}
  for(const [side,role] of Object.entries(roles)){
    poses[side]=poseOf(input[role]===undefined?{}:input[role],role)
  }
  const layout=input.layout===undefined?undefined:layoutOf(input.layout)
  return {poses,layout,shape:proportions(input.shape)}
}
export function encode({poses,layout,shape}){
  return JSON.stringify({right:poses.L,left:poses.R,layout,shape},null,2)+'\n'
}
