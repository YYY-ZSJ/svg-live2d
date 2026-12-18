import {cuffSteps,fitRim,rimPattern} from './sleeve-rim.mjs'
const tau=Math.PI*2
export const rows=36
const list=(count,fn)=>Array.from({length:count},(_,i)=>fn(i))
const smooth=x=>x*x*(3-2*x)
export const distance=([a,b,c],[x,y,z])=>Math.hypot(x-a,y-b,z-c)
const angles=list(cuffSteps,i=>tau*i/cuffSteps)
const unit=list(rows+1,i=>i/rows)
export const degrees=lift=>18+lift*144

// 在前臂坐标系校准斜口，再整体转到镜头。相机看到的投影宽度不参与周长约束。
function tube({rootRadius:r,openingRadius:R,length,slant,gather},lift,lag){
  const load=smooth(lift)*gather,gravity=Math.sin(lift*Math.PI)
  return (a,t)=>{
    const side=Math.cos(a),depth=Math.sin(a),flare=t**1.55
    const radius=r+(R-r)*flare
    const sag=gravity*R*.18*flare
    const x=side*radius*(1-.13*load*t)-sag+R*lag*flare
    const y=length*t*(1-load)-R*slant*depth*flare
    return [x,y,depth*radius*(1+.23*load*t)]
  }
}

// 只在肘侧形成回褶，褶浪在袖根和袖口均归零。按八条纵向线的平均布长求幅度。
const around=angles.map(a=>[Math.cos(a),Math.sin(a)])
// 前后错开的折峰逐渐减弱。根部和滚边不随褶峰改变。
const folds=unit.map(t=>around.map(([x,z])=>{
  const u=t/.73
  if(u>=1)return 0
  const v=u+(.094*x+.036*z)*Math.sin(Math.PI*u)
  return Math.sin(3*Math.PI*v)**2*(1-.54*u)*(1-.28*x)
}))
function displaced([x,y,z],i,j,amp){
  const w=amp*folds[j][i],[u,v]=around[i]
  return [x+w*u,y,z+w*v]
}
function seamLength(lines,amp){
  let length=0
  const count=8
  for(let i=0;i<cuffSteps;i+=cuffSteps/count){
    let prev=lines[0][i]
    for(let j=1;j<=rows;j++){
      const p=displaced(lines[j][i],i,j,amp)
      length+=distance(p,prev)
      prev=p
    }
  }
  return length/count
}
const rings=point=>unit.map(t=>angles.map(a=>point(a,t)))
export function cut(sleeve){
  const flat=tube(sleeve,0,0)
  return {rim:rimPattern(flat),length:seamLength(rings(flat),0)}
}
export function drape(sleeve,base,lift,lag=0){
  const fitted=fitRim(tube(sleeve,lift,lag),base.rim)
  const plain=rings(fitted.point)
  let lo=0,hi=sleeve.length*.35
  if(seamLength(plain,0)>=base.length)hi=0
  for(let k=0;k<17&&hi>0;k++){
    const mid=(lo+hi)/2
    if(seamLength(plain,mid)<base.length)lo=mid
    else hi=mid
  }
  const amp=(lo+hi)/2
  const cloth=plain.map((ring,j)=>ring.map((p,i)=>displaced(p,i,j,amp)))
  return {cloth,amp,length:seamLength(cloth,0),rim:fitted.ring}
}

export const cols=60
export function panels(skirt,bend,lag=0){
  const {waistHalf:w,hemHalf:h,frontLength:f,backLength:b,opening,pleats}=skirt
  // 开衩行插入网格。两侧缝在这一行及以上始终共点，以下前后片各自收边。
  const levels=[...new Set([...unit,opening])].sort((a,b)=>a-b)
  const split=levels.indexOf(opening)
  function section(front,t){
    const free=smooth(Math.max(0,(t-opening)/(1-opening)))
    const width=w+(h-w)*(1-(1-t)**1.3)
    return list(cols+1,i=>{
      const u=2*i/cols-1,a=u*Math.PI/2,center=i===0||i===cols?0:Math.cos(a)
      const pleat=Math.cos(Math.PI*u*pleats)*.026*h*t*t
      const x=Math.sin(a)*width*(1+(.08*bend+lag)*t*t-(front ? .12 : .035)*free)
      const raised=bend*w*.42*t*t
      const y=t*(f+(b-f)*(front?0:center*center))-raised*(front?center:0)
          +pleat*center*(front?1:-1)+free*(front?-.04:.08)*h
      const z=center*(w*(.68+.25*t)+pleat+(front?bend*t*w*.63:-lag*t*h))
      return [x,y,front?z:-z]
    })
  }
  return {front:levels.map(t=>section(true,t)),back:levels.map(t=>section(false,t)),split}
}
