import {clamp} from '../手模/skeleton.mjs'
import {dot,rotate,down,ease} from './axes.mjs'

// 每个截面以关节中心为原点，横向为肢体外侧，正深度朝向肘窝或膝前。
// 伸直时沿用上段骨骼的朝向，屈曲后骨点随铰链方向移动。尺寸使用模型毫米。
const mound=(d,span)=>ease(1-Math.abs(d)/span)
export function landmarkFrame(upper,lower,turn){
  const distal=rotate(lower,down)
  const lateral=dot(rotate(upper,[1,0,0]),distal)
  const depth=dot(rotate(upper,[0,0,1]),distal)
  const angle=Math.atan2(lateral,Math.max(.08,depth))*ease(turn/35)
  const c=Math.cos(angle),s=Math.sin(angle)
  const bend=ease(turn/115)
  function elbow(x,d,z){
    const side=c*x-s*z,h=s*x+c*z
    const [dx,dz]=olecranon(side,d,h,bend)
    return [x+dx*c+dz*s,z-dx*s+dz*c]
  }
  return {elbow}
}

function olecranon(x,d,z,bend){
  const a=Math.abs(x),v=clamp(x/29,-1,1)
  const back=ease((-z+5)/28),front=ease((z+2)/28)
  // 肱骨内外髁分列两边、位置错开。尺骨鹰嘴位于其间，屈肘时向外显露。
  const condyle=mound(d+9+v*5,23)
  const notch=mound(d-14,19)
  const bridge=mound(d-6,37)*mound(a-16,16)
  const tip=mound(d-3+4*bend,23)*mound(x+2,23)
  const dx=v*((3.8-.9*v)*condyle-2.1*notch)
  const dz=back*(-(4.9+2.2*bend)*tip+2.5*bridge-1.5*mound(x+5,13)*mound(d-20,37))-
    front*(2.6-1.3*bend)*mound(d+2+v*6,19)
  return [dx,dz]
}
