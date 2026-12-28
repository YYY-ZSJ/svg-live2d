import {add,mix,clamp} from '../手模/skeleton.mjs'
import {move,rotate,ease,scale} from '../肢体/axes.mjs'
import {armScale} from '../肢体/arm.mjs'
import {scene} from '../肢体/scene.mjs'
import {legPose} from '../肢体/leg-pose.mjs'
import {center,foot,mirror} from '../动作/joints.mjs'
import {sideName} from './surface.mjs'

function fitLayer(m,put,group,k,kind){
  const part=move(m,put)
  part.group=group
  // 两侧手臂来自同一份拓扑。共享的腕口编号只在本侧生效。
  if(m.sourceIds)part.sourceIds=m.sourceIds.map(i=>group+'_'+i)
  part.name=sideName(k)+m.name
  part.closed=false
  part.color=group==='legR'?14:2
  if(m.colors)part.colors=m.colors.map(c=>kind==='shoe'?c+20:c===2?13:part.color)
  return part
}
export function fitArm(rig,side){
  const k=mirror(side),model=scene(rig.p,side,'arm')
  const socket=rig.shoulderAt(side)
  const put=p=>add(socket,rotate(rig.shoulderPose,scale(p,armScale)))
  const parts=model.skin.map(m=>fitLayer(m,put,'arm'+side,k,'arm'))
  return {bones:model.bones.map(put),parts}
}
// 原画一前一后的两只靴子有不同基线。立体试穿统一站立地面，承重脚按实际鞋底校正。
export const floorY=(foot.L[1]+foot.R[1])/2+126
function floorOffset(model,side,hip,p){
  let lowest=-Infinity
  for(const m of model.shoe.length?model.shoe:[model.skin[1]]){
    for(const v of m.vertices)lowest=Math.max(lowest,hip[1]+v[1])
  }
  const rest=(foot.L[1]+foot.R[1])/2-foot[side][1]
  const lift=ease(p['lift'+side]/50)
  const aligned=clamp(floorY-lowest,rest-14,rest+14)
  return mix(aligned,rest,lift)
}
export function fitLeg(rig,side,include=true){
  const k=mirror(side)
  const {hip,joint,end}=legPose(side,rig.p)
  const root=rig.point(hip[0]-rig.p.hipX-center,798,0)
  const delta=add([hip[0]-center,hip[1],hip[2]],root,-1)
  // 只在髋口附近传递骨盆旋转，踝目标继续留在地面坐标。
  const m=scene(rig.p,side,'leg')
  delta[1]+=floorOffset(m,side,hip,rig.p)
  const put=p=>add(add(root,p),delta,ease(p[1]/265))
  const place=([x,y,z])=>put([x*k,y,z])
  const bones=[root,place(joint),place(end),put(m.bones[3])]
  const skin=m.skin.map(part=>fitLayer(part,put,'leg'+side,k,'leg'))
  if(!include)return {bones,parts:skin}
  const shoe=m.shoe.map(part=>fitLayer(part,put,'boots'+side,k,'shoe'))
  return {bones,parts:[...skin,...shoe]}
}

// 对每个高度从多个法向取两侧大腿的凸包。约束沿圆周插值，同一经线上的花边不会滑动。
const samples=48,step=10
const normals=Array.from({length:samples},(_,i)=>{
  const a=i*2*Math.PI/samples
  return [Math.sin(a),Math.cos(a)]
})
const cosines=normals.map(([x,z])=>normals.map(([a,b])=>a*x+b*z))
const minY=675,maxY=1305
// 截取大腿和膝部实际跨过每行的边线。投影量只在各高度记录一次，衣片与织带共用。
function supportTable(hip,legs){
  const rows=Array.from({length:1+(maxY-minY)/step},()=>new Float32Array(samples))
  for(const {parts} of legs){
    const {faces,vertices}=parts[0]
    for(const f of faces)for(let i=0;i<f.length;i++){
      const a=vertices[f[i]],b=vertices[f[(i+1)%f.length]]
      if(a[1]>=b[1])continue
      const start=hip[1]-632+minY
      for(let r=Math.max(0,Math.ceil((a[1]-start)/step));r<rows.length&&start+r*step<=b[1];r++){
        const t=(start+r*step-a[1])/(b[1]-a[1])
        const x=mix(a[0],b[0],t)-hip[0],z=mix(a[2],b[2],t)
        const row=rows[r]
        for(let j=0;j<samples;j++){
          const n=normals[j]
          row[j]=Math.max(row[j],n[0]*x+n[1]*z)
        }
      }
    }
  }
  return rows
}
function envelope(y,body){
  const drop=y-623,t=clamp(drop/300)
  const w=74+.312*drop+11*Math.sin(Math.PI*t),d=53+.235*drop+9*Math.sin(Math.PI*t)
  const support=normals.map(([x,z],i)=>Math.max(Math.hypot(x*w,d*z),body[i]+11))
  const delta=normals.map(([x,z],j)=>{
    const base=1/Math.hypot(x/w,z/d)
    let reach=Infinity
    for(let i=0;i<samples;i++){
      const dot=cosines[j][i]
      if(dot>0)reach=Math.min(reach,support[i]/dot)
    }
    return Math.max(0,reach-base)
  })
  return delta.map((r,i)=>.5*r+.25*(delta[(i+1)%samples]+delta[(i+samples-1)%samples]))
}
export function skirtClearance(rig,legs){
  const {hip}=rig
  const hull=supportTable(hip,legs)
  const margins=[]
  const table=hull.map((_,j)=>{
    const supported=normals.map((__,i)=>Math.max(...hull.slice(Math.max(0,j-2),j+3).map(r=>r[i])))
    margins.push(supported)
    return envelope(minY+j*step,supported)
  })
  const smooth=table.map((row,j)=>row.map((v,i)=>{
    let sum=0,weight=0
    for(let r=-5;r<=5;r++){
      const n=6-Math.abs(r)
      sum+=n*table[clamp(j+r,0,table.length-1)][i];weight+=n
    }
    return Math.max(v,sum/weight)
  }))
  // 斜向抬腿会同时改变下摆的高度和极角。抬升后重新求该射线与腿部外包面的交点。
  function shell(h,x,z){
    const row=margins[clamp(Math.round((h-hip[1]+632-minY)/step),0,margins.length-1)]
    let radius=Infinity
    for(let i=0;i<samples;i++){
      const dot=normals[i][0]*x+normals[i][1]*z
      if(dot>0)radius=Math.min(radius,(row[i]+10)/dot)
    }
    return radius
  }
  return (q,y,layer=0)=>{
    if(y<=minY||y>=maxY)return q
    const x=q[0]-hip[0],z=q[2],radius=Math.hypot(x,z)||1
    const u=(Math.atan2(x,z)/(2*Math.PI)+1)%1*samples
    const i=Math.floor(u)
    const at=row=>mix(row[i],row[(i+1)%samples],u-i)
    function reach(h){
      const v=(h-hip[1]+632-minY)/step
      const j=clamp(Math.floor(v),0,table.length-2)
      return mix(at(smooth[j]),at(smooth[j+1]),clamp(v-j))
    }
    const dy=ease((y-minY)/90)*ease((maxY-y)/210)
    const lift=reach(q[1])*.32*dy
    const gap=shell(q[1]-lift,x/radius,z/radius)-radius+layer
    const pull=reach(q[1]-lift)
    // 平滑取较大值，避免几层前裙在避让时压扁到一起。
    const out=(pull+gap+Math.hypot(pull-gap,3))*.5*dy
    return [q[0]+x/radius*out,q[1]-lift,q[2]+z/radius*out]
  }
}
