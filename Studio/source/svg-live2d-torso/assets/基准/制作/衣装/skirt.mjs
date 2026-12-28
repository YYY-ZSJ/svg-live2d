import {mix,clamp} from '../手模/skeleton.mjs'
import {ease} from '../肢体/axes.mjs'
import {strip,sideName,pi,embroidery,woven} from './surface.mjs'
import {section} from './form.mjs'
import {hanging} from './spine.mjs'
import {waterfall,backPanels} from './trains.mjs'

const sin=Math.sin,cos=Math.cos
export function skirtForm(a,y,push=0){
  const drop=Math.max(0,y-623),t=drop/300
  const pleat=cos(a*10)*1.5+cos(a*6)*1.5
  const width=74+.312*drop+11*sin(pi*clamp(t))+(pleat+3.7)*t
  const depth=53+.235*drop+9*sin(pi*clamp(t))+(pleat-1)*t
  return [(width+push)*sin(a),y,(depth+push)*cos(a)+3-10*t]
}
// 正面只包到左右第一道折边。侧后的裙摆沿真实的折返线连续延伸。
function waist(put,rig){
  return (a,y,r)=>{
    const q=put(...skirtForm(a,y,r),r)
    if(y>=744)return q
    const z=6.76+r*.218+(y-628)*.166+ease((y-628)/59)*(3+r*.18)
    const root=rig.point(...section(y,a,z))
    return q.map((v,i)=>mix(root[i],v,ease((y-623)/121)))
  }
}
// 星纹用布面长度定位。抬腿后面料向前翻起，金线不会跟着投影的横向位移拉长。
function applique(surface){
  const z=14
  function atDistance(start,end,point){
    const sampleCount=16
    const table=[0]
    let last=point(start)
    for(let i=1;i<=sampleCount;i++){
      const next=point(mix(start,end,i/sampleCount))
      const ds=Math.hypot(...next.map((v,j)=>v-last[j]))
      table.push(table[i-1]+ds)
      last=next
    }
    return distance=>{
      let i=1
      while(i<sampleCount&&table[i]<distance)i++
      const f=(distance-table[i-1])/Math.max(.01,table[i]-table[i-1])
      return mix(start,end,(i-1+clamp(f))/sampleCount)
    }
  }
  const scales=[-1,1].map(k=>({
    across:atDistance(0,.302,a=>surface(a*k,816,z)),
    along:atDistance(816,816+k*66,y=>surface(0,y,z))
  }))
  return (x,y,r)=>{
    const a=scales[Number(x>=0)].across(Math.abs(x))*Math.sign(x)
    const h=scales[Number(y>=816)].along(Math.abs(y-816))
    return surface(a,h,z+r)
  }
}
function apron(surface,tail){
  function front(s,t,r=0){
    const hem=898+20*Math.abs(s)**5
    const y=mix(629,hem,t)
    const a=s*mix(.971,.949,t)
    const q=skirtForm(a,y,6.5+r)
    const drop=ease((y-755)/163)
    q[2]-=drop*Math.abs(s)**3.4*37
    if(!drop)return surface(a,y,6.5+r)
    return tail(...q,6.5+r)
  }
  function panel(s,t,r=0){
    return surface(s*mix(.34,.402,t),mix(630,898-17*Math.abs(s)**1.55,t),11.5+r)
  }
  const pieces=[
    {...strip('前裙','skirt',3,24,48,(u,t)=>front(2*u-1,t)),blankBack:11},
    strip('前裙金缘','skirt',5,2,48,(u,t)=>front(2*u-1,.944+.022*t,1.2)),
    woven(strip('星纹垂片','panel',5,30,26,(u,t)=>panel(2*u-1,t)),26,
      (i,j)=>i>=2&&i<24&&j<29?3:null)
  ]
  const star=applique(surface)
  pieces.push(embroidery('前裙四芒星','panel',7,(x,y)=>star(x*35,816+y*49,1),.285),
    embroidery('裙星留白','panel',4,(x,y)=>star(x*7,816+y*11,2.6),.67))
  for(const k of [-1,1]){
    const side=sideName(k)
    const edge=(x,y,r)=>front(k*(.635+x),.894+y,r)
    pieces.push(
      strip(side+'前压线','skirt',5,24,1,(u,t)=>front(k*(.652-.028*t+.013*u),.02+.881*t,1.25),{reverse:k<0}),
      embroidery(side+'短裙金星','skirt',6,(x,y)=>edge(.103*x,.056*y,2.7),.31),
      embroidery(side+'压线小星','skirt',5,(x,y)=>edge(.062*x,.026*y-.072,2.4),.46))
  }
  return pieces
}

// 正背各有一对从扣座下方斜出的金带，长出腰封的部分缝入裙面，在侧缝处相接。
function sashes(surface){
  const parts=[]
  for(const k of [-1,1])for(const f of [1,-1]){
    const label=sideName(k)+(f>0?'前':'后')
    const opts={reverse:k*f>0}
    const at=(u,t)=>{
      const a=k*mix(.197,pi/2,t)
      const y=639+117*t+17*u-6*sin(t*pi)
      const r=12-6.6*ease((t-.583)/.28)
      return surface(f>0?a:pi-a,y,r)
    }
    parts.push(strip(label+'腰带交叉','belt',6,10,3,(u,t)=>at(u,t*.45),opts),
      strip(label+'斜饰','skirt',6,14,3,(u,t)=>at(u,.45+t*.55),opts))
  }
  return parts
}

export function skirt(rig,avoid,beltOnly=false){
  const put=(x,y,z,layer=0)=>avoid(hanging(rig,x,y,z),y,layer)
  const surface=waist(put,rig)
  const ties=sashes(surface)
  if(beltOnly)return ties.filter(m=>m.group==='belt')
  const sheet={put,surface}
  return [...backPanels(sheet),...[-1,1].flatMap(k=>waterfall(sheet,k)),...apron(surface,put),...ties]
}
