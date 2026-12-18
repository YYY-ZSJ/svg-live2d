import {rad,norm,add,cross,clamp} from '../手模/skeleton.mjs'
import {mul,rotate} from '../手模/skin.mjs'
export {mul,rotate}
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export const zero=[0,0,0],down=[0,1,0]
export const scale=(p,k)=>[p[0]*k,p[1]*k,p[2]*k]
export const sub=(p,q)=>add(p,q,-1)
export const unitTo=(a,b)=>norm(sub(b,a))
export function rotation(axis,angle){
  const q=[0,0,0,Math.cos(angle*rad/2)]
  q[axis]=Math.sin(angle*rad/2)
  return q
}
export function around(direction,roll=0){
  const turn=norm([...cross(down,direction),1+direction[1]])
  return roll?mul(turn,rotation(1,roll)):turn
}
export function interpolate(a,b,t){
  const sign=dot(a,b)+a[3]*b[3]<0?-1:1
  return norm(a.map((v,i)=>v*(1-t)+b[i]*t*sign))
}
export function ease(v){
  const t=clamp(v)
  return t*t*(3-2*t)
}
export function move(mesh,project){
  const out={...mesh,vertices:mesh.vertices.map(project)}
  if(mesh.plane)out.plane={...mesh.plane,axes:mesh.plane.axes.map(project)}
  if(mesh.knuckles)out.knuckles=mesh.knuckles.map(spot=>({...spot,axes:spot.axes.map(project)}))
  if(mesh.marks)out.marks=mesh.marks.map(({pts,weight})=>({pts:pts.map(project),weight}))
  return out
}
export function camera(yaw,pitch){
  const q=mul(rotation(0,pitch),rotation(1,yaw))
  return point=>rotate(q,point)
}