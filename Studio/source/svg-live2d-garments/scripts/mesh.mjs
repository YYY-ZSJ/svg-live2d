import {cols,degrees} from './cloth.mjs'

// OBJ 用 Y 向上、+Z 朝前。侧缝以上共享同一索引，开衩以下才分开。
function surface(){
  const lines=['# Open panels / Y up / Z front']
  let count=0
  function panel(name,grid,options={}){
    const {closed=false,flip=false,seam,split}=options
    lines.push('o '+name)
    const ids=grid.map((ring,j)=>ring.map(([x,y,z],i)=>{
      if(seam&&j<=split&&(i===0||i===cols))return seam[j][i]
      lines.push('v '+[x,-y,z].map(v=>Number(v.toPrecision(10))).join(' '))
      return ++count
    }))
    for(let j=1;j<ids.length;j++){
      const prev=ids[j-1],row=ids[j]
      for(let i=0;i<row.length-(closed?0:1);i++){
        const k=(i+1)%row.length
        const q=[prev[i],prev[k],row[k],row[i]]
        lines.push('f '+(flip?q.reverse():q).join(' '))
      }
    }
    return ids
  }
  return {panel,text:()=>lines.join('\n')+'\n'}
}
export function sleeveObj({cloth},lift){
  const angle=degrees(lift)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
  const obj=surface()
  obj.panel('sleeve',cloth.map(r=>r.map(([x,y,z])=>[c*x+s*y,c*y-s*x,z])),{closed:true})
  return obj.text()
}
export function skirtObj({front,back,split}){
  const obj=surface()
  const seam=obj.panel('front',front,{flip:true})
  obj.panel('back',back,{seam,split})
  return obj.text()
}
