import measured from './sections.json' with {type:'json'}
import {add,norm,mix,rad,clamp,cross} from '../手模/skeleton.mjs'
import {rotate,mul,rotation,around,dot,sub,unitTo,ease} from './axes.mjs'
import {flexion} from './flexion.mjs'

// 宽度取自母版肩、膝、腕、靴口的轮廓。侧向厚度、胫骨偏心及前臂起伏取自实测截面。
const fit={
  arm:[[0,70],[.12,72],[.35,69],[.74,64],[1,60],[1.22,63],[1.50,54],[1.77,43],[2,35]],
  leg:[[0,118],[.17,132],[.36,127],[.6,108],[.83,84],[.97,73],[1.08,72],[1.28,82],
    [1.39,81],[1.54,66],[1.69,51],[1.82,43],[1.91,39],[2,39]]
}

function section(part,row){
  const [t,...values]=row
  const stops=fit[part]
  const i=stops.findIndex(([h])=>h>=t)
  const [a,u]=stops[i-1],[b,v]=stops[i]
  const width=mix(u,v,(t-a)/(b-a))
  const xs=values.filter((_,i)=>i%2===0)
  const hi=Math.max(...xs),lo=Math.min(...xs)
  const k=width/(hi-lo),c=(hi+lo)/2
  const leg=part==='leg'
  const bias=leg?(mix(4*Math.sin(t*Math.PI),k*c*.85*ease((1.90-t)*3.5),ease((t-.94)/.21))):0
  const cross=xs.map((x,j)=>{
    const z=values[j*2+1]
    const thick=leg?1-.24*ease((t-1.78)/.2):.96
    return [bias+k*(x-c),0,k*z*thick]
  })
  return {t,cross}
}
export const sections=Object.fromEntries(Object.entries(measured).map(([id,rows])=>[id,rows.map(r=>section(id,r))]))

// 连接截面，首尾以独立端盖封闭。截面的顺序沿 X、Z 正向。
export function surface(rings,name){
  const vertices=rings.flat(),n=rings[0].length,faces=[]
  for(let j=1;j<rings.length;j++)for(let i=0;i<n;i++){
    const a=n*(j-1)+i,b=n*(j-1)+(i+1)%n
    faces.push([a,a+n,b+n,b])
  }
  const first=rings[0].map((_,i)=>i)
  faces.push(first,first.map(i=>vertices.length-1-i))
  return {name,vertices,faces,closed:true}
}
export function ends(points,center,t){
  return points.map(p=>add(center,sub(p,center),t))
}

// 最后一圈直接使用腕或踝的实际接口点。三角带连接两种拓扑，侧转也不会露出断边。
export function socket(skin,rim){
  const n=skin.faces.at(-1).length,b=skin.vertices.length,a=b-n
  const size=rim.length
  const distance=([x,y,z])=>Math.hypot(x-skin.vertices[a][0],y-skin.vertices[a][1],z-skin.vertices[a][2])
  const offset=rim.map(distance).reduce((best,v,i)=>v<distance(rim[best])?i:best,0)
  skin.faces.pop()
  skin.vertices.push(...rim.slice(offset),...rim.slice(0,offset))
  for(let i=0,j=0;i<n||j<size;){
    const u=a+i%n,v=b+j%size
    if((i+1)*size<=(j+1)*n)skin.faces.push([u,v,a+(++i)%n])
    else skin.faces.push([u,v,b+(++j)%size])
  }
  return skin
}

// 膝前和腘窝需要比小腿更密的截面。相邻原始截面按骨长插值，只在建模时生成一次。
function kneeRows(rows){
  const out=[]
  for(const [i,row] of rows.entries()){
    out.push(row)
    if(row.t<.84||row.t>=1.16)continue
    const next=rows[i+1],steps=Math.round((next.t-row.t)/.02)
    for(let j=1;j<steps;j++){
      const u=j/steps
      const cross=row.cross.map((p,k)=>p.map((x,a)=>mix(x,next.cross[k][a],u)))
      out.push({t:mix(row.t,next.t,u),cross})
    }
  }
  return out
}
const legRows=kneeRows(sections.leg)
// 头两圈为髋端盖。最末一圈是实际踝口，跟随脚的坐标系。
export function legStation(i){
  const row=Math.floor(i/legRows[0].cross.length)-2
  return row<0?0:(legRows[row]?.t??2)
}

export function legSurface({joint,end,turn},yaw){
  const u=norm(joint),v=unitTo(joint,end)
  const upper=around(u,turn/rad),lower=mul(norm([...cross(u,v),1+dot(u,v)]),upper)
  const target=around(v,yaw)
  const delta=mul([-lower[0],-lower[1],-lower[2],lower[3]],target)
  const twist=2*Math.atan2(delta[1],delta[3])/rad
  const angle=Math.acos(clamp(dot(u,v),-1,1))/rad
  const bend=flexion(upper,lower,joint,angle,1.28)
  const a=Math.hypot(...joint),b=Math.hypot(...sub(end,joint))
  const rows=legRows.map(({t,cross})=>{
    const distance=(t-1)*(t<1?a:b)
    const roll=rotation(1,twist*ease((t-1)/.82))
    return cross.map(p=>{
      const [x,,z]=rotate(roll,p)
      return bend(x,distance,z)
    })
  })
  rows.unshift(ends(rows[0],[0,-54,0],.32),ends(rows[0],[0,-68,0],.91))
  return rows
}
