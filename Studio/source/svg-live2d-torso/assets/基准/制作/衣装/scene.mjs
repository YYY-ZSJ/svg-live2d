import {standing} from './poses.mjs'
import {spine} from './spine.mjs'
import {mannequin,fittingCap} from './form.mjs'
import {bodice,emblem,girdle,leotard} from './bodice.mjs'
import {mapMeshes} from './surface.mjs'
import {skirt} from './skirt.mjs'
import {fitArm,fitLeg,skirtClearance} from './fit.mjs'
import {sleeveFrame,sleeves} from './sleeves.mjs'
import {shawl} from './shawl.mjs'

export const names={body:'躯干',top:'上衣',collar:'立领',badge:'胸章',drop:'吊坠',belt:'腰封',
  skirt:'前裙',panel:'星纹垂片',frill:'翻褶',mantle:'后披帛',train:'长尾'}
export const modes={outfit:'整套衣装',form:'躯干',chest:'上身与饰件',suit:'连身衣',belt:'腰带',wrap:'双袖',shawl:'背部披肩',skirt:'裙与披帛',sleeve:'广袖',fit:'全身试穿'}
const trunk=mannequin(),cap=fittingCap(),top=bodice(),belt=girdle()
const sides=['L','R']
export function assembly(pose={},mode='outfit',size=null){
  if(size&&mode!=='form')throw Error('新量体只生成躯干，衣装与四肢需另行合体')
  const rig=spine({...standing,...pose},size)
  const parts=[],bones=[]
  const body=items=>parts.push(...mapMeshes(items,([x,y,z])=>rig.point(x,y,z)))
  bones.push([350,447,526,632,702,798].map(y=>rig.point(0,y,0)))
  if(['form','chest','fit'].includes(mode))body(size?[mannequin(size.rows)]:[trunk,cap])
  if(['chest','outfit','fit','suit'].includes(mode)){
    body([...top,...emblem(rig.p.pendant)])
    parts.push(...leotard(rig))
  }
  if(['chest','outfit','skirt','fit','belt'].includes(mode))body(belt)
  if(['outfit','skirt','fit','belt'].includes(mode)){
    const legs=sides.map(side=>fitLeg(rig,side,mode==='fit'))
    const avoid=skirtClearance(rig,legs)
    parts.push(...skirt(rig,avoid,mode==='belt'))
    if(mode==='fit')for(const leg of legs){parts.push(...leg.parts);bones.push(leg.bones)}
  }
  if(['outfit','sleeve','fit','wrap','shawl'].includes(mode)){
    for(const side of mode==='sleeve'?['R']:sides){
      const arm=fitArm(rig,side)
      if(mode==='fit'||mode==='sleeve')parts.push(...arm.parts)
      const frame=sleeveFrame(rig,side,arm.bones)
      if(['fit','outfit','shawl'].includes(mode))parts.push(...shawl(rig,side,frame))
      if(mode!=='shawl')parts.push(...sleeves(side,frame))
      bones.push(arm.bones)
    }
  }
  return {parts,bones,rig}
}
