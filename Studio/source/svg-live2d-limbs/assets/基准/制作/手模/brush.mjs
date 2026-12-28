import {between,clamp} from './skeleton.mjs'
import {point} from './curves.mjs'

// 只在装入模板时找一次落笔点。掌心取靠近观察者的三角面，手背取另一侧。
function binding({rest,faces},[x,y],side){
  let best=-Infinity,hit
  function sample(i,j,k){
    const a=rest[i],b=rest[j],c=rest[k]
    if(x<Math.min(a[0],b[0],c[0])||x>Math.max(a[0],b[0],c[0]))return
    const ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-a[0],vy=c[1]-a[1]
    const det=ux*vy-vx*uy
    if(side*det<1e-6)return
    const u=((x-a[0])*vy-(y-a[1])*vx)/det
    const v=((y-a[1])*ux-(x-a[0])*uy)/det,w=1-u-v
    if(u<0||v<0||w<0)return
    const z=(w*a[2]+u*b[2]+v*c[2])*side
    if(z<=best)return
    best=z
    hit=points=>points[i].map((n,d)=>n*w+points[j][d]*u+points[k][d]*v)
  }
  for(const f of faces)for(let j=2;j<f.length;j++)sample(f[0],f[j-1],f[j])
  return hit
}

// 一笔两端细，中部略重。只取连续可见的部分，手指盖住的线不会穿出来。
function stroke(pts,weight){
  if(pts.length<5)return ''
  const a=pts[0],b=pts.at(-1),i=(pts.length-1)/2,m=between(pts[Math.floor(i)],pts[Math.ceil(i)],.5)
  const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)
  if(len<3.8)return ''
  const w=weight*clamp(len/9)*clamp((pts.length-4)/8)/len
  const control=k=>point([2*m[0]-(a[0]+b[0])/2-k*w*dy,2*m[1]-(a[1]+b[1])/2+k*w*dx])
  return 'M'+point(a)+'Q'+control(1)+' '+point(b)+'Q'+control(-1)+' '+point(a)+'Z'
}

// 三点控制笔势。坐标可来自截面参数或局部网格的正、侧投影。
function samples(a,b,c,project){
  return Array.from({length:21},(_,i)=>{
    const t=i/20
    return project(between(between(a,b,t),between(b,c,t),t))
  }).filter(Boolean)
}
export function attach(surface){
  return (side,a,b,c,weight)=>{
    const stamps=samples(a,b,c,p=>binding(surface,p,side))
    return points=>({weight,pts:stamps.map(bind=>bind(points))})
  }
}
export function visibleInk(marks,visible){
  let d=''
  for(const {pts,weight} of marks){
    let keep=[]
    for(const p of pts){
      if(visible(p))keep.push(p)
      else if(keep.length){d+=stroke(keep,weight);keep=[]}
    }
    d+=stroke(keep,weight)
  }
  return d
}
