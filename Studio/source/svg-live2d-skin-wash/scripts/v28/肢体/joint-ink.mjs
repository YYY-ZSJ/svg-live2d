import {applyWash,blankWash,falloff} from '../手模/wash.mjs'
import {fingerWash} from '../手模/knuckles.mjs'
import {ease} from './axes.mjs'

// 以膝盖半宽为基准。正面只压髌骨下缘的两个斜面，纵向留出髌韧带，侧面顺胫骨退回。
const kneeWidth=36
function knee(x,y,z,{bend}){
  const u=x/kneeWidth,v=y/kneeWidth,w=z/kneeWidth
  const front=ease((w+.08)/.84),back=ease((.08-w)/.85)
  const d=v-.5-.08*bend+.05*u
  const a=Math.abs(u)-.53+.32*d-.06*d*d
  const wing=falloff((a/(.285-.052*d))**2+(d/.7)**2)
  const warm=falloff((u/1.16)**2+((v-.21)/1.14)**2)
  const recess=falloff((u/.97)**2+((v+.08+.1*u)/.47)**2)
  const corner=falloff(((Math.abs(u)-.83)/.36)**2+((v-.05)/.69)**2)
  return front*(wing*(9.4+2.1*bend-.90*u)+(1.45+1.88*u*u)*warm)+back*((6.4+4*bend)*recess+2.5*warm)+2.8*corner
}

// 肘窝顺前臂斜向压暗，外侧沿尺骨鹰嘴两边退色。屈肘时内侧缩短、外侧展开。
const elbowWidth=29
function elbow(x,y,z,{bend,stretch}){
  const u=x/elbowWidth,v=y/elbowWidth,w=z/elbowWidth
  const inside=ease((w+.14)/.84),outside=ease((.16-w)/.92)
  const warm=falloff((u/1.32)**2+((v-.04)/1.15)**2)
  const hollow=falloff(((u+.12)/.97)**2+((v+.06+.19*u-.12*u*u)/(.42-.14*bend))**2)
  const tip=falloff(((Math.abs(u+.05)-.48+.24*v)/.43)**2+((v-.18)/.84)**2)
  const rim=falloff(((Math.abs(u)-.78)/.45)**2+((v+.1+.19*u)/.72)**2)
  // 折叠时肘窝沿角平分线移向表面。距离上限也要随开合变化，避免截断阴影。
  const reach=ease((1.68*stretch-w)/.55)
  return reach*inside*((5.1+4.3*bend)*hollow+1.9*warm)+outside*(tip*6.2+warm*(3.4+1.2*bend))+3.6*rim
}

// depth 与 ink 一起筛掉其他肢体、袖面、裙片和甲面。相互遮挡的同色皮肤再由局部空间排除。
export function jointInk(parts,grid,shaft){
  const paths=blankWash()
  for(const part of parts){
    if(!part.plane&&!part.knuckles)continue
    const view={...grid,skin:part.color??(part===shaft?255:1)}
    if(part.knuckles)fingerWash(view,part.knuckles,paths)
    if(part.plane?.kind==='knee')applyWash(paths,view,part.plane,2*kneeWidth,1.4,knee)
    if(part.plane?.kind==='elbow')applyWash(paths,view,part.plane,elbowWidth*(1.1+1.65*part.plane.stretch),1.16,elbow)
  }
  return paths
}

export {knee,elbow,kneeWidth,elbowWidth}
