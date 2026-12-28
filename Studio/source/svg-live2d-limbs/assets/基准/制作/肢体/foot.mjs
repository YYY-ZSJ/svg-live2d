import feet from './feet.json' with {type:'json'}
import {clamp,rad} from '../手模/skeleton.mjs'

// 人体足部和鞋楦分别建模。高跟时跟骨抬起，趾根仍可绕前掌水平放平。
export function shapeFoot(raw,heel){
  const [x,y,z]=raw
  const a=31*rad*heel*clamp((y+.6*z+62)/70)*clamp((y+60)/42)
  const c=Math.cos(a),s=Math.sin(a)
  const mtp=118,sole=63
  const k=clamp((z-mtp+14)/28),t=k*k*(3-2*k)
  const dy=(1-c)*(y-sole)-s*(z-mtp)
  const dz=(1-c)*(z-mtp)+s*(y-sole)
  return [(x-7-.026*z)*.763,(c*y+s*z+t*dy)*.9,(c*z-s*y+t*dz)*.93]
}
export function ankleRim(side){
  const angle=([x,y,z])=>Math.atan2(z+10,x-8)
  return feet[side].vertices.map((p,i)=>({p,i})).filter(({p})=>p[1]===-60)
    .sort((a,b)=>angle(a.p)-angle(b.p)).map(item=>item.i)
}
export function makeFoot(side,heel=1){
  const {faces,vertices}=feet[side]
  return {name:'脚',rim:ankleRim(side),faces,vertices:vertices.map(p=>shapeFoot(p,heel))}
}