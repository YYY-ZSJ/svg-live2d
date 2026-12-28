import {mirror} from '../动作/joints.mjs'
import {elbowShift,upperModel,sleeveAnchor} from './arm.mjs'
import {vectorize} from './vector.mjs'
import {legProjection} from './projection.mjs'
import {swatches,ink} from './finish.mjs'

export function legInk({skin,trim}){
  const strokes=[['skin',ink.skin,skin.edge],['digits',ink.bone,skin.crease],
    ['leather',ink.paper,trim.edge]]
  for(const [slot,color] of Object.entries(swatches)){
    strokes.push(['trim'+slot,color,trim.colors[slot]??''])
  }
  strokes.push(['fold',ink.crease,trim.crease],['edge',ink.outline,trim.edge])
  return strokes
}

function mountLeg(svg,side){
  const get=name=>svg.getElementById(name+'_'+side)
  const draft=get('flat_leg'),body=get('limb_leg'),boots=get('limb_shoe')
  const paths=new Map([...body.querySelectorAll('path')].map(el=>[el.id,el]))
  draft.style.display='none';body.style.display='inline'
  const calculate=legProjection(side)
  let last
  return (pose,parts)=>{
    const {key,bare,depth,paths:shape}=parts?.['leg'+side]??calculate(pose)
    if(key!==last){
      boots.style.display=bare?'none':'inline'
      for(const [name,,d] of legInk(shape))paths.get('limb_'+name+'_'+side).setAttribute('d',d||'M0 0')
    }
    last=key
    return depth
  }
}
function mountUpper(svg,side,draw){
  const outline=svg.getElementById('upper_arm_'+side+'_outline')
  const lift=svg.getElementById('elbow_frame_'+side)
  const trims=['trim_base_','trim_flap_'].map(id=>svg.getElementById(id+side))
  let pitch,roll
  return pose=>{
    if(pitch===pose['armDepth'+side]&&roll===pose['armRoll'+side])return
    pitch=pose['armDepth'+side];roll=pose['armRoll'+side]
    const [dx,dy]=elbowShift(pose,side)
    for(const band of trims)band.setAttribute('transform',sleeveAnchor([dx,dy],side))
    lift.setAttribute('transform','translate('+dx*mirror(side)+' '+dy+')')
    outline.setAttribute('d',draw([upperModel(pose,side)],{inside:false,radius:2.9}).edge)
  }
}
export function mountLimbs(svg){
  if(!svg.getElementById('limb_leg_R'))return
  const draw=vectorize(1.5)
  const legs=['L','R'].map(s=>mountLeg(svg,s))
  const arms=['L','R'].map(s=>mountUpper(svg,s,draw))
  const supports=['L','R'].map(s=>svg.getElementById('support_'+s))
  return (pose,parts)=>{
    arms.forEach(draw=>draw(pose))
    const left=legs[0](pose,parts),right=legs[1](pose,parts)
    const near=supports[Number((Math.abs(left-right)<5?pose.liftL<=pose.liftR:left<right))]
    const group=near.parentNode
    if(group===supports[0].parentNode&&group===supports[1].parentNode&&group.lastElementChild!==near)group.append(near)
  }
}
