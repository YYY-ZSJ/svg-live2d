import {skeleton,projection,clamp} from './skeleton.mjs'
import {palette,deform} from './skin.mjs'

// 平面转腕与向镜头弯腕在同一个腕心上，末端的前臂保持原位。
function pivot(pose){
  const roll=projection(pose.turn,0)
  const turn=projection(0,pose.tilt,pose.wrist)
  return p=>{
    const a=roll(p),b=turn(a)
    const t=clamp((p[0]+25)/52),k=t*t*(3-2*t)
    if(k===1)return b
    if(!k)return a
    const q=a.map((x,i)=>x+(b[i]-x)*k)
    const scale=Math.hypot(...a)/(Math.hypot(...q)||1)
    return q.map(n=>n*scale)
  }
}
export function handMesh(template,pose){
  const bones=skeleton(template,pose)
  const transforms=palette(template,bones),turn=pivot(pose)
  const project=template.fit?p=>turn(template.fit(p)):turn
  const close=clamp((pose.index-.73)/.2)
  const pressure=close*close*(3-2*close)*(3.7+3.9*pose.oppose)
  const vertices=template.vertices.map((p,i)=>{
    const q=deform(p,template.weights[i],transforms)
    // 食指握紧时压在虎口下方，大鱼际受压处轻微内陷。
    if(pressure&&p[0]>35&&p[0]<79&&p[1]<-6){
      const r=((p[0]-57)/20)**2+((p[1]+21)/15)**2+((p[2]-20)/18)**2
      q[2]-=pressure*clamp(1-r)**2
    }
    return project(q)
  })
  return {vertices,faces:template.faces,bones,project}
}
