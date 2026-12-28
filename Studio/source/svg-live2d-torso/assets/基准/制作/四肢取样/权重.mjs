import {armCage,palm,radius} from '../肢体/arm-mesh.mjs'
import {subdivision} from '../手模/subdivide.mjs'
import {ease} from '../肢体/axes.mjs'

// 腕部与手指沿用手模原权重，先按整条手臂细分，再按最终导出的焊点顺序重排。
function controlWeights([along],i){
  const influence=new Float64Array(22)
  if(i>=palm.weights.length){
    influence[1]=ease((along+radius+45)/90)
    influence[0]=1-influence[1]
    return influence
  }
  const wrist=ease((along+25)/52)
  const mix=palm.weights[i]
  for(let j=0;j<mix.length;j+=2){
    const k=mix[j],w=mix[j+1]
    if(k)influence[k+2]+=w
    else{
      influence[1]+=w*(1-wrist)
      influence[2]+=w*wrist
    }
  }
  return influence
}
export function armWeights(parts){
  const order=[...new Set(parts.flatMap(m=>m.sourceIds))]
  const control=armCage.vertices.map(controlWeights)
  const {positions}=subdivision(armCage)
  const rows=order.map(()=>[])
  for(let i=0;i<22;i+=3){
    const values=positions(control.map(row=>[row[i],row[i+1]||0,row[i+2]||0]))
    for(const [j,id] of order.entries())values[id].forEach((w,k)=>{
      if(w>1e-7)rows[j].push(i+k,w)
    })
  }
  return rows
}
export function legWeights(mesh,knee,ankle){
  return mesh.vertices.map(([,h])=>{
    const bend=ease((h-knee[1]+64)/128),foot=ease((h-ankle[1]+102)/113)
    return [0,1-bend,1,bend-foot,2,foot]
  })
}
