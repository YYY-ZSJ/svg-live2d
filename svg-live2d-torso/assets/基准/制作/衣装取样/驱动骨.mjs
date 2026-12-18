import {armBones,legBones} from '../四肢取样/控制骨.mjs'
import {armScale} from '../肢体/arm.mjs'
import {rotate,unitTo} from '../肢体/axes.mjs'
import {add} from '../手模/skeleton.mjs'
import {hanging} from '../衣装/spine.mjs'
import {sleeveFrame} from '../衣装/sleeves.mjs'
import {tau} from '../衣装/surface.mjs'
import {eachSide,mirror} from '../动作/joints.mjs'

export const garmentChains=[
  ['前裙','skirt',0,126,913],
  ['后披帛','mantle',0,-193,1466],
  ['翻褶.左','frillR',231,-18,1030],['翻褶.右','frillL',-231,-18,1030],
  ['长尾.左','trainR',196,-166,1487],['长尾.右','trainL',-196,-166,1487]
]
export const label=side=>side==='R'?'.L':'.R'
const forward=[0,0,1]
export function skeleton({rig,bones,parts},bodyOnly=false){
  const list=[]
  function attach(name,parent,head,tail,guide=forward){
    return list.push([name,parent,head,tail,guide])-1
  }
  const [neck,chest,thorax,belt,,hips]=bones[0]
  const direction=y=>rotate(rig.frame(y),forward)
  const pelvis=attach('骨盆',-1,hips,belt,direction(718))
  const lumbar=attach('腰椎',pelvis,belt,thorax,direction(580))
  const ribs=attach('胸廓',lumbar,thorax,chest,direction(482))
  const shoulder=attach('颈肩',ribs,chest,neck,direction(398))
  const clavicle=side=>attach('锁骨'+label(side),shoulder,rig.point(mirror(side)*13,416,-1),rig.shoulderAt(side),direction(430))
  if(bodyOnly){
    eachSide.forEach(clavicle)
    return list
  }
  attach('吊坠',ribs,rig.point(0,471,70),rig.point(0,502,80),direction(471))
  for(const [name,id,x,z,y]of garmentChains){
    if(id.startsWith('train')){
      const side=Math.sign(x)
      const parent=list.findIndex(([n])=>n===name.replace('长尾','翻褶')+'摆')
      const pivot=hanging(rig,side*257,1250,-249)
      const base=attach(name+'根',parent,hanging(rig,side*224,1100,-124),pivot)
      attach(name+'摆',base,pivot,hanging(rig,x,y,z))
      continue
    }
    const at=t=>hanging(rig,x*(.3+.7*t),637+(y-637)*t,z*(.29+.71*t))
    const base=attach(name+'根',pelvis,at(0),at(.45))
    attach(name+'摆',base,at(.45),at(1))
  }
  for(const [i,side] of eachSide.entries()){
    const suffix=label(side)
    const arm=bones[3+i],socket=arm[0]
    const parent=clavicle(side)
    const turn=p=>rotate(rig.shoulderPose,p)
    const put=p=>add(socket,turn(p),armScale)
    const index=list.length
    for(const [name,k,a,b,n] of armBones(rig.p,side))attach(name+suffix,k<0?parent:index+k,put(a),put(b),turn(n))
    const start=list.length
    const skin=parts.filter(p=>p.group==='leg'+side)
    for(const [name,k,a,b,n] of legBones({bones:bones[i+1],skin}))attach(name+suffix,k<0?pelvis:start+k,a,b,n)
    const {bell}=sleeveFrame(rig,side,arm)
    function center(t){
      let total=[0,0,0]
      for(let j=0;j<16;j++)total=add(total,bell(j*tau/16,t),1/16)
      return total
    }
    const root=center(0),mid=center(.53),tip=center(1)
    const normal=unitTo(mid,bell(0,.53))
    const cuff=attach('广袖'+suffix,index+1,root,mid,normal)
    attach('袖口'+suffix,cuff,mid,tip,normal)
  }
  return list
}
