import {ease,move,sub,scale} from './axes.mjs'
import {add,mix} from '../手模/skeleton.mjs'
import {armStation} from './arm-mesh.mjs'
import {legStation} from './sections.mjs'

// 留出远端 37% 覆盖腕环和靴筒，避免连接处重复缩放。
const transitionEnd=.63
const minAspect=.74
const bones=['upperArm','forearm','thigh','shin']
const shapeKeys=[...bones,'armWidth','legWidth','handSize','footSize']
export function proportions(shape){
  if(shape===undefined)return
  if(!shape||typeof shape!=='object'||Array.isArray(shape))throw Error('shape 需要比例对象')
  for(const [k,v] of Object.entries(shape)){
    if(!shapeKeys.includes(k))throw Error('未知四肢尺寸 '+k)
    if(!Number.isFinite(v)||v<.72||v>1.3)throw Error(k+' 请使用 0.72 至 1.30 的比例')
  }
  for(const [i,k] of bones.entries()){
    const width=shape[i<2?'armWidth':'legWidth']??1
    if((shape[k]??1)/width<minAspect)throw Error(k+' 相对太短，须重定关节的横截面')
  }
  for(const [segment,tip] of [['forearm','handSize'],['shin','footSize']]){
    if((shape[segment]??1)/(shape[tip]??1)<minAspect)throw Error(segment+' 相对 '+tip+' 过短，请重定过渡区')
  }
  return shape
}

// 上一段取肩或髋作原点，下一段从已适配的肘或膝继续。骨轴方向不随尺寸变化。
export function adjust(model,kind,shape){
  if(!shape)return model
  const arm=kind==='arm',tipSize=(arm?shape.handSize:shape.footSize)??1
  const radial=(arm?shape.armWidth:shape.legWidth)??1
  const {skin,shoe,mask,bones:[root,joint,end,tip]}=model
  if(kind==='foot'){
    const resize=p=>scale(p,tipSize)
    return {...model,skin:skin.map(m=>move(m,resize)),shoe:shoe.map(m=>move(m,resize)),
      mask:mask&&move(mask,resize),bones:model.bones.map(resize),apartScale:tipSize}
  }
  const first=(arm?shape.upperArm:shape.thigh)??1,second=(arm?shape.forearm:shape.shin)??1
  const axis=sub(end,joint)
  const mid=scale(joint,first),last=add(mid,axis,second)
  const distal=p=>add(last,sub(p,end),tipSize)
  const aroundJoint=p=>add(mid,sub(p,joint),radial)
  const [shaft,part]=skin
  // 使用未屈伸时的截面序号。手越过肘、深屈膝时，空间最近点会认错骨段。
  function resizePoint(p,i){
    const u=arm?armStation(shaft.sourceIds[i]):legStation(i)
    if(u>=2)return distal(p)
    if(u<=1)return add(scale(p,radial),joint,(first-radial)*ease(u))
    // 位移按骨段分摊，腕口和靴筒所在的末段与手脚使用同一个变换。
    const t=u-1,blend=ease(t/transitionEnd)
    if(blend===1)return distal(p)
    const w=mix(radial,tipSize,blend)
    return add(add(mid,sub(p,joint),w),axis,(second-w)*blend)
  }
  const body={...shaft,vertices:shaft.vertices.map(resizePoint)}
  if(shaft.plane)body.plane={...shaft.plane,axes:shaft.plane.axes.map(aroundJoint)}
  return {...model,skin:[body,move(part,distal)],shoe:shoe.map(m=>move(m,distal)),
    mask:mask&&move(mask,distal),bones:arm?[root,mid,last]:[root,mid,last,distal(tip)]}
}
