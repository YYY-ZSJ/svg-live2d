import assert from 'node:assert/strict'
import {armWeights,legWeights} from '../四肢取样/权重.mjs'
import {eachSide} from '../动作/joints.mjs'
import {ease,dot,sub} from '../肢体/axes.mjs'
import {shoulderWeight} from '../衣装/spine.mjs'
import {label,garmentChains} from './驱动骨.mjs'

export function weights(model,bones,bodyOnly=false){
  const mapping=new Map(bones.map(([name],i)=>[name,i]))
  function index(name){
    const value=mapping.get(name)
    assert.ok(Number.isInteger(value),name)
    return value
  }
  const mix=(a,b,t)=>[index(a),1-t,index(b),t]
  function trunk(y){
    if(y<477)return mix('颈肩','胸廓',ease((y-403)/74))
    if(y<575)return mix('胸廓','腰椎',ease((y-484)/91))
    return mix('腰椎','骨盆',ease((y-575)/69))
  }
  if(bodyOnly){
    const shoulder=([x,y])=>{
      const t=shoulderWeight(x,y)
      const row=trunk(y).map((v,i)=>i%2?v*(1-t):v)
      if(t>0)row.push(index('锁骨'+label(x>=0?'R':'L')),t)
      return row
    }
    return model.parts.map(m=>m.vertices.map(shoulder))
  }
  const rigid={stand:'颈肩',badge:'胸廓',drop:'吊坠',belt:'骨盆',collar:'颈肩'}
  function piece({group,vertices}){
    if(rigid[group])return vertices.map(()=>[index(rigid[group]),1])
    if(group==='body'||group==='top'||group==='shawl')return vertices.map(([,y])=>trunk(y))
    if(group==='panel')group='skirt'
    if(group==='frill'||group==='train')group+=vertices[0][0]>0?'R':'L'
    const [name,,,,height]=garmentChains.find(([,id])=>id===group)
    // 长摆的缝边与翻褶共享权重，再沿布幅过渡到长摆控制骨。
    if(group.startsWith('train'))return vertices.map(([,y])=>{
      if(y<=1275)return mix(name.replace('长尾','翻褶')+'摆',name+'根',ease((y-1180)/95))
      return mix(name+'根',name+'摆',ease((y-1275)/145))
    })
    return vertices.map(([,y])=>{
      const t=(y-632)/(height-632)
      if(t<.18)return mix('骨盆',name+'根',ease(t/.18))
      return mix(name+'根',name+'摆',ease((t-.23)/.45))
    })
  }
  const table=new Map()
  const byGroup=id=>model.parts.filter(m=>m.group===id)
  for(const [i,s] of eachSide.entries()){
    const suffix=label(s)
    const remap=(row,start)=>row.map((v,i)=>i%2?v:v+index(start+suffix))
    const arms=byGroup('arm'+s)
    const order=[...new Set(arms.flatMap(m=>m.sourceIds))]
    const raw=armWeights(arms.map(m=>({sourceIds:m.sourceIds.map(key=>+key.split('_').at(-1))})))
    const groups=new Map(order.map((id,i)=>[id,remap(raw[i],'上臂')]))
    for(const m of arms)table.set(m,m.sourceIds.map(id=>groups.get(id)))
    const [,knee,ankle]=model.bones[i+1]
    for(const m of [...byGroup('leg'+s),...byGroup('boots'+s)]){
      table.set(m,legWeights(m,knee,ankle).map(row=>remap(row,'大腿')))
    }
    const [,,base,end]=bones[index('广袖'+suffix)]
    const axis=sub(end,base)
    for(const m of [...byGroup('armband'+s),...byGroup('pin'+s)])table.set(m,m.vertices.map(()=>[index('上臂'+suffix),1]))
    for(const m of byGroup('shawl'+s)){
      table.set(m,m.vertices.map(([x])=>mix('胸廓','上臂'+suffix,ease(Math.abs(x)/148))))
    }
    for(const m of byGroup('sleeve'+s)){
      table.set(m,m.vertices.map(p=>{
        const t=dot(sub(p,base),axis)/dot(axis,axis)
        if(t<.33)return mix('前臂'+suffix,'广袖'+suffix,ease(t/.33))
        return mix('广袖'+suffix,'袖口'+suffix,ease((t-.5)/.9))
      }))
    }
  }
  return model.parts.map(m=>table.get(m)??piece(m))
}
