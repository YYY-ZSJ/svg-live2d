import {floorY} from './fit.mjs'
import {tones} from './vector.mjs'
import {surfaceBuffers} from '../采样/clay.mjs'
import {displayMesh} from '../肢体/exchange.mjs'

export const colors=Object.fromEntries(Object.entries(tones).map(([k,[hex]])=>
  [k,hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255)]))
export const mtlName='Whitewing26.mtl'
export function fabrics(){
  return Object.entries(colors).map(([k,c])=>
    'newmtl thread_'+k+'\nKd '+c.map(v=>v.toFixed(6)).join(' ')+'\nillum 1\n').join('\n')
}
// 保留可独立选择的布片，用试衣台合并缝边后的法线导出，防止导入后出现横向折痕。
export function clothNormals(parts){
  // 广袖已是整片，仍给筒身导出连续法线，避免通用查看器默认逐面着色。
  const skin=parts.filter(m=>(m.sourceIds&&!m.group.startsWith('arm'))||m.name.endsWith('广袖'))
  const indices=new Map(),normals=new Map()
  const {dir}=surfaceBuffers(displayMesh({skin,shoe:[]},indices))
  for(const [m,ids] of indices){
    normals.set(m,ids.map(i=>[dir[3*i],dir[3*i+1],dir[3*i+2]]))
  }
  return normals
}
export function garmentObj(parts){
  const smooth=clothNormals(parts)
  const lines=['# Whitewing | V26 | Y up | units: mm','mtllib '+mtlName]
  let start=1,firstNormal=1
  for(const [j,m] of parts.entries()){
    lines.push('o '+String(j+1).padStart(3,'0')+'_'+m.name,'g '+m.group)
    for(const [x,y,z] of m.vertices)lines.push('v '+[x,floorY-y,z].map(v=>v.toFixed(4)).join(' '))
    const normals=smooth.get(m)
    if(normals)for(const [x,y,z] of normals)lines.push('vn '+[x,-y,z].map(v=>v.toFixed(7)).join(' '))
    const index=k=>normals?(start+k)+'//'+(firstNormal+k):start+k
    let color
    m.faces.forEach((f,i)=>{
      const t=m.colors?.[i]??m.color
      if(color!==t)lines.push('usemtl thread_'+(color=t))
      lines.push('f '+[...f].reverse().map(index).join(' '))
    })
    start+=m.vertices.length
    if(normals)firstNormal+=normals.length
  }
  return lines.join('\n')+'\n'
}
