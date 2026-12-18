import {expandHands} from '../手模/controls.mjs'
import {fittings,fittingById} from './poses.mjs'
import {modes} from './scene.mjs'
import {bodyChannels,bodyKeys} from '../动作/joints.mjs'
import {parseDraft,discrete,posture} from '../动作/score.mjs'

function fields(data,allowed,label){
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error(label+'必须是 JSON 对象')
  for(const key of Object.keys(data))if(!allowed.includes(key))throw Error('未知'+label+'字段 '+key)
}
function number(v,min,max,name){
  if(!Number.isFinite(v)||v<min||v>max)throw Error(name+' 应在 '+min+' 到 '+max+' 之间')
  return v
}
function patch(overrides){
  fields(overrides,Object.keys(bodyChannels),'姿势')
  for(const [key,v] of Object.entries(overrides)){
    const [label,min,max]=bodyChannels[key]
    number(v,min,max,key+' · '+label)
    if(discrete(key)&&!Number.isInteger(v))throw Error(key+' 是离散开关或枚举，请使用整数')
  }
}

export function request(input,bodyOnly=false,frame=1,camera={}){
  if(input?.format==='whitewing-motion'){
    const frames=parseDraft(input)
    if(!Number.isInteger(frame)||frame<1||frame>frames.length)throw Error('帧号应在 1 到 '+frames.length+' 之间')
    input={pose:frames[frame-1].pose}
  }else if(frame!==1)throw Error('只有 .motion.json 可以选择帧号')
  fields(input,['preset','pose','mode','yaw','pitch'],'视图')
  fields(camera,['mode','yaw','pitch'],'机位')
  const {preset='rest',pose={},mode='form',yaw=0,pitch=0}={...input,...camera}
  if(typeof preset!=='string'||!Object.hasOwn(fittingById,preset))throw Error('未知姿势 '+preset)
  if(typeof mode!=='string'||!Object.hasOwn(modes,mode))throw Error('未知观察部件 '+mode)
  if(bodyOnly&&mode!=='form')throw Error('换体型请用 form 单独看躯干，衣物需重新合体')
  number(yaw,-180,180,'转面角度')
  number(pitch,-90,90,'俯仰角度')
  patch(pose)
  const base=fittingById[preset].pose
  const values=posture({...base,...expandHands(pose,base)})
  const match=fittings.find(f=>bodyKeys.every(k=>f.pose[k]===values[k]))
  return {id:match?.id??'',mode,yaw,pitch,pose:values}
}
