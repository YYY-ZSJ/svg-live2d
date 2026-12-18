import {proportions} from './制作/肢体/proportions.mjs'
import {bodyChannels,neutral} from './制作/动作/joints.mjs'
import {actions,elbowDemo} from './制作/动作/poses.mjs'
import {score} from './制作/动作/score.mjs'
import {expandHands} from './制作/手模/controls.mjs'
import {frameOf,viewScene,pen} from './制作/肢体/scene.mjs'

export const library=[elbowDemo,...actions]
export const shots={arm:'完整手臂',leg:'完整腿部',bare:'脚',shoe:'鞋靴',apart:'脚靴分开'}
export const sides={R:'角色左',L:'角色右'}
export const makeSvg=scale=>{
  const draw=pen(scale)
  return (model,yaw,pitch)=>{
    const part=viewScene(model,yaw,pitch),{box}=frameOf(part,1,1.10)
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+box.join(' ')+'">'+draw(part)+'</svg>'
  }
}
function range(value,min,max,label){
  if(!Number.isFinite(value)||value<min||value>max)throw Error(label+' 应在 '+min+' 至 '+max+' 之间')
}
export function resolve(input={}){
  const {action='rest',time=0,yaw=0,pitch=0,pose={},shape,...extra}=input
  if(Object.keys(extra).length)throw Error('未知字段 '+Object.keys(extra))
  const clip=library.find(x=>x.id===action)
  if(!clip&&action!=='rest')throw Error('未知动作 '+action)
  range(time,0,clip?.duration??0,'time')
  range(yaw,-180,180,'yaw')
  range(pitch,-90,90,'pitch')
  if(!pose||typeof pose!=='object'||Array.isArray(pose))throw Error('pose 必须是键值对象')
  for(const [name,value] of Object.entries(pose)){
    if(!Object.hasOwn(bodyChannels,name))throw Error('未知通道 '+name)
    const [,min,max]=bodyChannels[name]
    range(value,min,max,name)
    if(/^(hand|palm|shoe)[LR]$/.test(name)&&!Number.isInteger(value))throw Error(name+' 使用整数槽')
  }
  const base=clip?score(clip).at(time):neutral
  return {action,time,yaw,pitch,shape:proportions(shape),pose:{...base,...expandHands(pose,base)}}
}
