// 双四元数只混合刚性骨段的位移和旋转，握拳时保留指节体积。
import {cross,norm,add} from './skeleton.mjs'

const root=[0,0,0,1,0,0,0,0]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export const mul=([x,y,z,w],[a,b,c,d])=>[
  w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c
]

export function rotate(q,p){
  const v=cross(q,p)
  return add(add(p,v,2*q[3]),cross(q,v),2)
}
function betweenAxes(a,b){
  return norm([...cross(a,b),1+dot(a,b)])
}
export function transform(p,q,turn){
  const [x,y,z]=add(q,rotate(turn,p),-1)
  return [...turn,...mul([x*.5,y*.5,z*.5,0],turn)]
}
function segment(p,q,u,v,back,nail){
  const aim=betweenAxes(u,v)
  const a=norm(cross(v,rotate(aim,back))),b=norm(cross(v,nail))
  const twist=.5*Math.atan2(dot(cross(a,b),v),dot(a,b))
  const t=Math.sin(twist)
  const rot=mul([v[0]*t,v[1]*t,v[2]*t,Math.cos(twist)],aim)
  return transform(p,q,rot)
}

export function palette(mesh,bones){
  const bonesToSkin=[root]
  mesh.bases.forEach((base,i)=>{
    const start=mesh.joints[i+1][0],q=bones[i+1].joints[0]
    const turn=betweenAxes(norm(add(start,base,-1)),norm(add(q,base,-1)))
    bonesToSkin.push(transform(base,base,turn))
  })
  for(let k=0;k<bones.length;k++){
    const {joints,axes,nails}=bones[k],points=mesh.joints[k]
    for(let i=0;i<3;i++){
      const axis=norm(add(points[i+1],points[i],-1))
      bonesToSkin.push(segment(points[i],joints[i],axis,axes[i],mesh.normals[k],nails[i]))
    }
  }
  return bonesToSkin
}

export function deform(p,weights,transforms){
  if(weights.length===2&&weights[0]===0)return p.slice()
  const ref=transforms[weights[0]]
  let x=0,y=0,z=0,w=0,s=0,t=0,u=0,v=0
  for(let i=0;i<weights.length;i+=2){
    const q=transforms[weights[i]]
    const k=weights[i+1]*(dot(ref,q)+ref[3]*q[3]<0?-1:1)
    x+=q[0]*k;y+=q[1]*k;z+=q[2]*k;w+=q[3]*k
    s+=q[4]*k;t+=q[5]*k;u+=q[6]*k;v+=q[7]*k
  }
  const a=p[0],b=p[1],c=p[2]
  const k=2/(x*x+y*y+z*z+w*w)
  const h=y*c-z*b,g=z*a-x*c,f=x*b-y*a
  return [
    a+k*(w*(h+s)+y*(f+u)-z*(g+t)-x*v),
    b+k*(w*(g+t)+z*(h+s)-x*(f+u)-y*v),
    c+k*(w*(f+u)+x*(g+t)-y*(h+s)-z*v)]
}
