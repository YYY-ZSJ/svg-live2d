import {add} from '../手模/skeleton.mjs'
import {rotate,ease} from '../肢体/axes.mjs'
import {strip,sideName,pi,seal,blend} from './surface.mjs'

// 披肩沿肩胛骨穿到两侧袖山。内端是背心的 V 尖，外端和翻领使用同一圈接缝。
export function shawl(rig,side,{k,band,braid}){
  const name=sideName(k),group='shawl'+side
  const back=rotate(rig.shoulderPose,[0,0,-1])
  const opts={reverse:k>0}
  // 上臂大幅前伸时，让披带绕过肋侧，再回到袖山。
  const reach=ease((rig.p['armDepth'+side]-35)/20)
  function span(u,t,d=0){
    const a=rig.point(0,582+t*12,-67)
    const end=.798*pi
    const b=blend(band(end,.004,1.77),braid(end,1,1.52),t)
    const q=blend(a,b,u)
    const turn=Math.abs(rig.p['arm'+side])
    const depth=(18+Math.min(1,turn/68)*39+reach*19)*Math.sin(pi*u)+d*(1-u**9)
    q[1]+=Math.sin(pi*u)*(1-t)*5
    return add(q,back,depth)
  }
  const items=[
    strip(name+'后肩披带',group,4,10,24,(u,t)=>span(u,t),opts),
    strip(name+'披肩上缘',group,5,2,24,(u,t)=>span(u,t*.102,1.5),opts),
    strip(name+'披肩下缘',group,6,2,24,(u,t)=>span(u,.858+t*.142,1.5),opts)
  ]
  if(k>0)items.push(seal('披肩中心菱片','shawl',6,(x,y,z)=>rig.point(-x,571+y,-62-z+.275*y),0,0,-1,20,28,5.4,4,.685))
  return items
}

// 翻领下层从羽扣向外挑出，前后两面共用外尖。
export function lapel(side,{k,base,braid,up}){
  function point(u,t){
    const a=pi*(1.298*u-.5)
    const f=Math.sin(a),c=Math.cos(a)
    const edge=braid(a,1,1.37)
    const end=base(58*f,-65+33*f-54*up,55*c)
    return blend(edge,end,t*(.54+.46*f)*(1-ease((u-.779)/.221)))
  }
  return [strip(sideName(k)+'袖山折角','armband'+side,4,7,32,point,{reverse:k<0})]
}
