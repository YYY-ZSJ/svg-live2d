import {heightAt} from './height.mjs'
import {clamp,mix,rad,add} from '../手模/skeleton.mjs'
import {rotation,mul,rotate,ease} from '../肢体/axes.mjs'
import {shoulder,center,beltY,mirror,sockets} from '../动作/joints.mjs'
import {spin} from './surface.mjs'

export const chestHeight=shoulder[1],neckY=350
export const turnLimit=21,hipLimit=11
export const shoulderX=shoulder[0]-center
export const restCloth={twist:0,pelvis:0,sway:0,trainLift:0,turn:0,breath:0,lean:0,bow:0,waist:0,
  hipRoll:0,hipX:0,hipY:0,shrugL:0,shrugR:0,cuffs:0,hem:0,pendant:0}

export const shoulderWeight=(x,y)=>ease((Math.abs(x)-23)/60)*ease(1-Math.abs(y-424)/90)

// 环绕躯干的同一站位共享旋转。中心线沿弧长积分，前倾时胸廓不会缩扁。
// 按躯干纵向分配胸廓、腰椎、骨盆的旋转，衣片与配饰从同一坐标取样。
export function spine(raw,size=null){
  const p={...restCloth,...raw}
  const yaw=p.twist+turnLimit*p.turn
  const bend=p.bow*44
  const lean=p.waist+p.lean*2.75
  const height=y=>heightAt(y,size?.heights)
  const hip=[p.hipX,height(beltY)+p.hipY,0]
  function angles(y){
    const q=ease((beltY+48-y)/217)
    return [mix(p.pelvis,yaw,q),bend*ease((686-y)/164),mix(p.hipRoll,lean,ease((642-y)/146))]
  }
  const frame=y=>{
    const [turn,pitch,tilt]=angles(y)
    return mul(rotation(2,tilt),mul(rotation(1,turn),rotation(0,-pitch)))
  }
  const start=296,end=888,step=4
  const rows=[]
  for(let y=start;y<=end;y+=step)rows.push({q:frame(y),height:height(y)})
  const mid=(beltY-start)/step
  rows[mid].o=hip
  for(const sign of [-1,1]){
    for(let i=mid+sign;rows[i];i+=sign){
      const y=start+(i-sign*.5)*step
      const span=(rows[i].height-rows[i-sign].height)*(1+.022*p.breath*ease((beltY-y)/125))
      rows[i].o=add(rows[i-sign].o,rotate(frame(y),[0,span,0]))
    }
  }
  function point(x,y,z){
    const t=clamp((y-start)/step,0,rows.length-1),i=Math.min(rows.length-2,Math.floor(t))
    const a=rows[i],b=rows[i+1]
    const u=size?.heights?clamp((height(y)-a.height)/(b.height-a.height)):t-i
    const shrug=(x>=0?p.shrugR:p.shrugL)*shoulderWeight(x,y)
    x=x*(1+.009*p.breath*ease(1-Math.abs(y-490)/112))-Math.sign(x)*3*shrug
    z*=1+.033*p.breath*ease(1-Math.abs(y-502)/105)
    const local=[x,-17*shrug,z]
    const v=add(a.o,rotate(a.q,local)),w=add(b.o,rotate(b.q,local))
    return [mix(v[0],w[0],u),mix(v[1],w[1],u),mix(v[2],w[2],u)]
  }
  const shoulderAt=side=>point(mirror(side)*(size?.shoulderHalf??shoulderX),chestHeight,-1)
  const hipAt=side=>point(mirror(side)*(size?.hipHalf??(sockets.R[0]-center)),sockets[side][1],0)
  // 鞠躬时肩窝随胸腔前送，上臂仍受重力约束，手不会跟着胸廓甩到身后。
  const shoulderPose=mul(rotation(2,lean),mul(rotation(1,yaw),rotation(0,-bend*.14)))
  return {p,point,hip,frame,shoulderAt,hipAt,shoulderPose,angles,yaw}
}

// 站姿的针脚在骨盆坐标中固定，裙腰以下才逐层回到重力方向。
export function hanging({p,hip},x,y,z){
  const drop=Math.max(0,y-beltY)
  const hem=ease(drop/495),tip=ease(drop/830)
  const follow=1-.52*hem
  const tilt=rad*p.hipRoll*follow
  const wind=(p.sway+p.hem)*rad
  const pos=spin([x,drop,z],p.pelvis*follow+wind/rad*2*hem)
  const dy=(y-beltY)*(1-p.hipY*.00056*tip)
  const side=pos[0]*Math.cos(tilt)-dy*Math.sin(tilt)-wind*drop*(2.9+1.55*tip)
  const lift=p.trainLift*tip
  return add(hip,[side,pos[0]*Math.sin(tilt)+dy*Math.cos(tilt)-lift*96,pos[2]-lift*190])
}
