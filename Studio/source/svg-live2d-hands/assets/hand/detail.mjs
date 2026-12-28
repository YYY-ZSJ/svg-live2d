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
  for(const f of faces){sample(f[0],f[1],f[2]);sample(f[2],f[3],f[0])}
  return hit
}

// 一笔两端细，中部略重。只取连续可见的部分，手指盖住的线不会穿出来。
function stroke(pts,weight){
  if(pts.length<5)return ''
  const a=pts[0],b=pts.at(-1),m=pts[pts.length>>1]
  const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)
  if(len<3.8)return ''
  const w=weight*clamp(len/9)*clamp((pts.length-4)/8)/len
  const control=k=>point([2*m[0]-(a[0]+b[0])/2-k*w*dy,2*m[1]-(a[1]+b[1])/2+k*w*dx])
  return 'M'+point(a)+'Q'+control(1)+' '+point(b)+'Q'+control(-1)+' '+point(a)+'Z'
}

export function detail(surface){
  const strokes=[]
  function brush(side,a,b,c,weight,joint){
    const stamps=[]
    for(let i=0;i<=18;i++){
      const t=i/18
      const p=between(between(a,b,t),between(b,c,t),t)
      const attach=binding(surface,p,side)
      if(attach)stamps.push(attach)
    }
    strokes.push({stamps,weight,joint})
  }
  // 大鱼际弧，掌横纹。手背只留两处肌腱和握紧时屈起的指根。
  brush(1,[27,-3],[48,-4],[58,-24],1.1)
  brush(1,[58,22],[61,6],[71,-8],.87)
  brush(-1,[31,-5],[49,-7],[68,-15],.75)
  brush(-1,[42,6],[53,7],[65,11],.65)
  const names=['index','middle','ring','little']
  for(let i=0;i<names.length;i++){
    const x=[80,80,76,70][i],y=[-22,-4,10,24][i]
    brush(-1,[x-4,y-5],[x+2,y],[x-3,y+4.7],1,names[i])
  }
  return (points,{width,scale,x0,y0,near},pose)=>{
    let d=''
    for(const {stamps,weight,joint} of strokes){
      const w=weight*(joint?clamp((pose[joint]-.3)/.7):1)
      if(!w)continue
      let pts=[]
      for(const bind of stamps){
        const p=bind(points)
        const i=Math.round(p[1]*scale+y0)*width+Math.round(p[0]*scale+x0)
        if(Math.abs(near[i]-p[2])<.8)pts.push(p)
        else if(pts.length){d+=stroke(pts,w);pts=[]}
      }
      d+=stroke(pts,w)
    }
    return d
  }
}
