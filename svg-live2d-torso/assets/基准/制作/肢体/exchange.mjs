import {move} from './axes.mjs'

// 输出各自的对象、索引和名称。Y 轴换成向上，Z 轴朝观察者。
export function objFile(model){
  const lines=['# Whitewing V25 | millimetres | separate meshes']
  let offset=1
  for(const [kind,parts] of [['Anatomy',model.skin],['Boot',model.shoe]]){
    for(const [index,{name,vertices,faces}] of parts.entries()){
      lines.push('o '+kind+'_'+(index+1)+'_'+name)
      for(const [x,y,z] of vertices)lines.push('v '+[x,-y,z].map(v=>v.toFixed(4)).join(' '))
      for(const face of faces)lines.push('f '+[...face].reverse().map(i=>i+offset).join(' '))
      offset+=vertices.length
    }
  }
  return lines.join('\n')+'\n'
}
export function displayMesh(model,indicesByPart){
  const vertices=[],faces=[],shared=new Map()
  for(const item of [...model.skin,...model.shoe]){
    // OBJ 分件各自可选，观察灯光时仍让腕口两侧共用原法线。
    const indices=item.vertices.map((p,i)=>{
      const id=item.sourceIds?.[i]
      if(id!==undefined){
        if(shared.has(id))return shared.get(id)
        shared.set(id,vertices.length)
      }
      return vertices.push(p)-1
    })
    indicesByPart?.set(item,indices)
    for(const f of item.faces)faces.push(f.map(i=>indices[i]))
  }
  return {vertices,faces}
}

export function claySpace(model){
  const mesh=displayMesh(model)
  const far=Math.max(...mesh.vertices.map(([x,y,z])=>Math.abs(z)))
  const zoom=Math.min(1,340/Math.max(1,far))
  return {mesh:move(mesh,p=>p.map(v=>v*zoom)),zoom}
}