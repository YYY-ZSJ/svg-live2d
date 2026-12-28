// 角色母版的水平中心为局部 X=0。三维 Y 向下、Z 向前。所有曲面保持固定点序。
import {add,mix,rad,clamp} from '../手模/skeleton.mjs'
import {move,scale,ease} from '../肢体/axes.mjs'
export const pi=Math.PI,tau=pi*2
export const sideName=k=>k>0?'角色左':'角色右'
export const blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t))
export const series=(count,f)=>Array.from({length:count},(_,i)=>f(i))
export function strip(name,group,color,rows,cols,point,{loop=false,cap=false,reverse=false}={}){
  const vertices=[],faces=[],n=loop?cols:cols+1
  for(let r=0;r<=rows;r++){
    for(let c=0;c<n;c++){
      vertices.push(point(c/cols,r/rows,r,c))
      if(!r||c===cols)continue
      const a=(r-1)*n+c,b=(r-1)*n+(c+1)%n
      faces.push([a,b,b+n,a+n])
    }
  }
  if(cap){
    for(const sign of [0,1]){
      const start=sign*rows*n
      const center=scale(vertices.slice(start,start+n).reduce((p,q)=>add(p,q),[0,0,0]),1/n)
      const tip=vertices.push(center)-1
      for(let i=0;i<n;i++){
        const f=[tip,start+i,start+(i+1)%n]
        faces.push(sign?f:f.reverse())
      }
    }
  }
  if(reverse)faces.forEach(f=>f.reverse())
  return {name,group,color,vertices,faces}
}
export function lathe(name,group,color,levels,point,cols=64,cap=false){
  return strip(name,group,color,levels.length-1,cols,(u,_,r)=>point(u*tau,levels[r],r),{loop:true,cap})
}
export function band(name,group,color,center,thickness,project,steps=48){
  return strip(name,group,color,1,steps,(u,v)=>project(u*tau,center(u*tau)+(v-.5)*thickness),{loop:true})
}
// 徽章与宝石有自己的厚度，侧向、背向仍能看到托座和金属包边。
export function seal(name,group,color,point,x,y,z,rx,ry,depth,points=0,ratio=.5){
  const n=points?2*points:40
  const profiles=[[.94,0],[1,.21],[1,.76],[.88,1]]
  return strip(name,group,color,profiles.length-1,n,(t,_,i,j)=>{
    const [r,d]=profiles[i],a=t*tau,w=points&&j%2?ratio:1
    return point(x+rx*Math.sin(a)*r*w,y-ry*Math.cos(a)*r*w,z+d*depth)
  },{loop:true,cap:true})
}
export const mapMeshes=(parts,project)=>parts.map(m=>move(m,project))
export function spin([x,y,z],degrees){
  const a=degrees*rad,c=Math.cos(a),s=Math.sin(a)
  return [x*c+z*s,y,z*c-x*s]
}

// 多圈采样使刺绣沿底布弯曲，内角和四个尖端固定在同一块面料上。
export function embroidery(name,group,color,project,ratio=.32){
  return strip(name,group,color,10,64,(u,t,_,i)=>{
    const a=Math.floor(i/8)*pi/4,b=a+pi/4,l=(i%8)/8
    const r=i%16<8?1:ratio,r2=1+ratio-r
    const x=mix(Math.sin(a)*r,Math.sin(b)*r2,l)
    const y=-mix(Math.cos(a)*r,Math.cos(b)*r2,l)
    return project(x*(1-.999*t),y*(1-.999*t))
  },{loop:true})
}

// 在同一张布的参数网格中分配金线和底色。包边跟随原有折线，不另浮一层。
export function woven(mesh,columns,paint){
  mesh.colors=mesh.faces.map((_,i)=>paint(i%columns,Math.floor(i/columns))??mesh.color)
  return mesh
}

// 以等距控制排定义滚边，曲线通过每个控制点，翻回时切向连续。
export function curve(points,u){
  const x=clamp(u)*(points.length-1)
  const j=Math.min(points.length-2,Math.floor(x)),t=x-j
  const a=points[Math.max(j-1,0)],b=points[j],c=points[j+1],d=points[Math.min(j+2,points.length-1)]
  return b.map((v,i)=>mix(v,c[i],ease(t))+.5*t*(1-t)*((1-t)*(c[i]-a[i])-t*(d[i]-v)))
}

// 布片分开编辑，缝边在观察时共用顶点法线。沿用腕口的共点编号规则。
export function seam(upper,lower,steps,offset=-steps-1){
  upper.sourceIds??=[]
  lower.sourceIds??=[]
  const start=upper.vertices.length+offset
  for(let i=0;i<=steps;i++){
    const id=lower.name+'_'+i
    upper.sourceIds[start+i]=id
    lower.sourceIds[i]=id
  }
}
