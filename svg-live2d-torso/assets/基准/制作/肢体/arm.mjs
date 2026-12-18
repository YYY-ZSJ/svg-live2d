import anatomy from './upper.json' with {type:'json'}
import {rad,add,mix} from '../手模/skeleton.mjs'
import {armRadius} from '../手模/depth.mjs'
import {point} from '../手模/curves.mjs'
import {upper,lower,shorten,shoulder,elbow,center} from '../动作/joints.mjs'
import {sections,ends,surface} from './sections.mjs'
import {rotation,mul,rotate,ease} from './axes.mjs'

// 袖根的图稿坐标仅用作绑定锚点，真实骨长统一从肩肘腕的测量值缩放。
export const armScale=(upper.length+lower.length)/(anatomy.lengths[0]+anatomy.lengths[1])
const upperLength=anatomy.lengths[0]*armScale
export const foreLength=anatomy.lengths[1]*armScale
export const sleeveScale=foreLength/lower.length
const elbowIndex=sections.arm.findIndex(s=>s.t===1)
const upperRows=sections.arm.slice(0,elbowIndex+1)
const foreRows=sections.arm.slice(elbowIndex)
export const armCut=-56
const elevation=(pose,side)=>(pose['armDepth'+side]??0)
export const upperSpan=(pose,side)=>upperLength*Math.cos(elevation(pose,side)*rad)
export function elbowShift(pose,side){
  const k=upperSpan(pose,side)/upper.length-1
  return [(elbow[0]-shoulder[0])*k,(elbow[1]-shoulder[1])*k]
}

// 肩饰固定在上臂，袖口绕肘转动。上臂前抬时，肩饰向肘收拢。
export function sleeveAnchor([dx,dy],side){
  // 翻领母版取自衣装台自然站姿。沿上臂方向缩短，羽缘宽度保持不变。
  const rest=upperLength*Math.cos(13*rad),size=upper.length*(1+dy/(elbow[1]-shoulder[1]))/rest
  const k=side==='L'?-1:1,x=center+k*(shoulder[0]-center),y=shoulder[1],a=upper.angle*k
  return 'translate('+(x-dx*k)+' '+(y-dy)+') rotate('+(-a)+') scale(1 '+size+') rotate('+a+') translate('+(-x)+' '+(-y)+')'
}
function shoulderCap(){
  const cap=[]
  for(const h of [-34,-30,-23,-12,0]){
    const r=Math.sqrt(35*35-h*h)
    cap.push(upperRows[0].cross.map((p,i)=>{
      const angle=2*Math.PI*i/upperRows[0].cross.length
      return [Math.cos(angle)*r,h,Math.sin(angle)*r]
    }))
  }
  return cap
}
export const cap=shoulderCap()
export function upperModel(pose,side){
  const tilt=rotation(0,elevation(pose,side))
  const twist=rotation(1,pose['armRoll'+side]??0)
  const q=mul(rotation(2,-upper.angle),mul(tilt,twist))
  const rows=upperRows.map(({t,cross})=>cross.map(([x,_,z])=>[x,upperLength*t,z]))
  const tip=ends(rows.at(-1),[0,upperLength+31,0],.28)
  const rings=[...cap,...rows,tip].map(r=>r.map(p=>add(rotate(q,p),[...shoulder,0])))
  return surface(rings,'肩与上臂')
}

// 局部 X 指向手指，Z 朝镜头。前臂向远端逐步旋转，肘端保持上臂的方向。
export function foreModel(pose,side,turn){
  const cos=1-shorten*pose['depth'+side],sin=Math.sqrt(1-cos*cos)
  const length=foreLength*cos
  const rings=foreRows.map(({t,cross})=>{
    const angle=mix(pose['armRoll'+side]??0,-turn,ease((t-1.03)/.97))
    const q=rotation(1,angle)
    const u=(t-2)*foreLength
    return cross.map(p=>{
      const [x,_,z]=rotate(q,p)
      return [u*cos-z*sin,x,u*sin+z*cos]
    })
  })
  return {rings,length}
}

function boundsAt(rings,x){
  let lo=Infinity,hi=-Infinity
  for(let i=1;i<rings.length;i++)for(let j=0;j<rings[i].length;j++){
    const [a,u]=rings[i-1][j],[b,v]=rings[i][j]
    if(x<Math.min(a,b)||x>Math.max(a,b))continue
    const y=mix(u,v,(x-a)/(b-a||1))
    lo=Math.min(lo,y);hi=Math.max(hi,y)
  }
  return [lo,hi]
}
function sweep(points){
  let d='Q'
  for(let i=1;i<points.length-1;i++){
    const a=points[i],b=points[i+1]
    d+=point(a)+' '+point(i===points.length-2?b:[(a[0]+b[0])/2,(a[1]+b[1])/2])+' '
  }
  return d
}
export function joinArm(model,contour){
  const {arm,holes}=contour
  const {rings,length}=model
  const start=rings[0].map(p=>add(p,[-60,0,0]))
  const cross=[start,...rings]
  const low=[],high=[]
  for(let i=0;i<=14;i++){
    const x=mix(-length,armCut,i/14)
    const [a,b]=boundsAt(cross,x),t=ease((x-armCut+39)/39)
    low.push([x,mix(a,.024*x-armRadius(x),t)])
    high.push([x,mix(b,.024*x+armRadius(x),t)])
  }
  return 'M'+(-length)+' '+low[0][1].toFixed(2)+sweep(low)+arm.slice(arm.indexOf('Q'))+sweep(high.reverse())+'Z'+holes
}
