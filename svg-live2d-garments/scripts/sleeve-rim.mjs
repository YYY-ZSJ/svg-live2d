// 同一条自由边在网格和正面 SVG 中采用相同的缝点顺序。
export const cuffSteps=72
const step=2*Math.PI/cuffSteps
const rim=sample=>Array.from({length:cuffSteps},(_,i)=>sample(i*step,1))
const mix=(a,b,t)=>a+(b-a)*t
const at=(n,i)=>((i%n)+n)%n

function measure(points){
  let length=0,x=0,y=0,z=0,left=Infinity,right=-Infinity
  const edges=[]
  for(let i=0;i<points.length;i++){
    const p=points[i],q=points[(i+1)%points.length]
    const l=Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])
    length+=l;edges.push(l)
    left=Math.min(left,p[0]);right=Math.max(right,p[0])
    x+=p[0];y+=p[1];z+=p[2]
  }
  return {length,edges,span:right-left,center:[x/points.length,y/points.length,z/points.length]}
}
export const rimPattern=sample=>measure(rim(sample))

// 在同一圈上按原裁片每一段的长度重新取点。均摊起点偏移，避免把整圈的扭力压在一条侧缝上。
function redistribute(points,pattern){
  const {edges,length}=measure(points)
  const n=points.length
  let delta=0,mean=0
  for(let i=0;i<n;i++){
    mean+=delta
    delta+=edges[i]-pattern.edges[i]
  }
  const shifts=[]
  let distance=mean/n,index=distance<0?-n:0,cursor=index<0?-length:0
  const ring=points.map((_,i)=>{
    while(cursor+edges[at(n,index)]<distance)cursor+=edges[at(n,index++)]
    const j=at(n,index),t=(distance-cursor)/edges[j]
    shifts.push(index+t-i)
    distance+=pattern.edges[i]
    return points[j].map((v,k)=>mix(v,points[(j+1)%n][k],t))
  })
  return {ring,shifts}
}

// 先校准椭圆的横向与进深，再按真实三维弧长恢复整圈。袖根不动，袖面和刺绣逐渐跟上缝点。
export function fitRim(sample,pattern){
  const points=rim(sample)
  const {length,span,center}=measure(points)
  const chord=span*pattern.length/length
  const ratio=Math.max(pattern.span*.98,Math.min(chord,pattern.span*1.04))/chord
  if(Math.abs(length-pattern.length)<1e-7&&ratio===1)return {ring:points,point:sample}
  const shaped=ratio===1?length:measure(points.map(([x,y,z])=>[x*ratio,y,z/ratio])).length
  const scale=pattern.length/shaped
  const scales=[scale*ratio,scale,scale/ratio]
  function adjust(p,t){
    for(let i=0;i<3;i++)p[i]+=(p[i]-center[i])*(scales[i]-1)*t*t
    return p
  }
  const {ring,shifts}=redistribute(points.map(p=>adjust(p,1)),pattern)
  // 折线重新分段后的弦长略小于弧长，补足闭环误差。
  const repair=pattern.length/measure(ring).length
  for(let k=0;k<3;k++)scales[k]*=repair
  for(const p of ring)for(let k=0;k<3;k++)p[k]=center[k]+(p[k]-center[k])*repair
  function point(a,t,rise=0){
    if(t===0)return sample(a,t,rise)
    const u=a/step,i=Math.floor(u)
    const shift=mix(shifts[at(cuffSteps,i)],shifts[at(cuffSteps,i+1)],u-i)
    const v=u+shift*t*t*(3-2*t),j=Math.floor(v)
    const p=sample(j*step,t,rise),q=sample((j+1)*step,t,rise)
    for(let k=0;k<3;k++)p[k]=mix(p[k],q[k],v-j)
    return adjust(p,t)
  }
  return {point,ring}
}
