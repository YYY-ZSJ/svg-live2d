import template from '../手模/shape.json' with {type:'json'}
import torso from './upper.json' with {type:'json'}
import {subdivision} from '../手模/subdivide.mjs'
import {fingerRegions} from '../手模/knuckles.mjs'
import {handLines} from '../手模/detail.mjs'
import {ease} from './axes.mjs'

export const [humerus,radius]=torso.lengths
const toPalm=([x,d,z])=>[d-humerus-radius,-z,-x]
const toArm=([d,x,z])=>[-z,d+humerus+radius,-x]

// 沿用实测肩、肱二头肌、尺骨和桡骨的非对称轮廓，袖内预留收边余量。
export const proximal=torso.vertices.map(([x,y,z])=>{
  const shoulder=ease(1-y/83)
  const taper=.89-.06*shoulder+.05*ease((108-y)/83)
  const center=[(x+14*shoulder)*taper,y-5,(z+1.4)*taper]
  const round=ease((32-y)/45)
  const scale=1+round*(42/Math.max(1,Math.hypot(...center))-1)
  return [center[0]*scale,5+center[1]*scale,center[2]*scale]
})
export const palm={...template,vertices:template.vertices.map(([x,y,z])=>{
  const t=ease((17-x)/31),rim=ease((-x-11)/47)
  return [x,y*(1+.127*t*(1-rim)),z*(1-.046*t)]
})}

// 先跨腕部做整片细分，再按原有面组分件，腕上的同一个顶点只变形一次。
export const armCage={
  vertices:[...palm.vertices,...proximal.map(toPalm)],
  faces:[...palm.faces,...torso.faces],
  nail:[...palm.nail,...proximal.map(()=>-1)]
}
const smooth=subdivision(armCage)
const armRest=smooth.rest.map(toArm)
const count=template.faces.reduce((n,f)=>n+f.length,0)
const handFaces=smooth.faces.slice(0,count),armFaces=smooth.faces.slice(count)
const handSurface={rest:smooth.rest,faces:handFaces}
const handInk=handLines(handSurface),digits=fingerRegions(template,handSurface)
const nail=handFaces.map(f=>f.reduce((s,i)=>s+smooth.nails[i],0)>0?2:1)

function piece(name,faces){
  const used=[...new Set(faces.flat())]
  const map=new Map(used.map((v,i)=>[v,i]))
  const local=faces.map(f=>f.map(v=>map.get(v)))
  return (coords,marks)=>({name,vertices:used.map(i=>coords[i]),faces:local,marks,sourceIds:used})
}
const near=piece('上臂与前臂',armFaces),far=piece('手掌与五指',handFaces)
// 按肘部邻边方向平顺稀疏环之间的变化，不跨越肘窝两侧的折叠。
const neighbors=armRest.map(()=>new Set())
for(const face of armFaces)for(const [j,i] of face.entries()){
  neighbors[i].add(face.at(j-1));neighbors[face.at(j-1)].add(i)
}
const blendRows=armRest.flatMap((p,i)=>{
  const d=p[1]-humerus
  if(Math.abs(d)>129)return []
  return [{i,n:[...neighbors[i]],w:ease((129-Math.abs(d))/53)*(.36+.31*ease((Math.abs(d)-19)/28))}]
})
function soften(points){
  for(let pass=0;pass<5;pass++){
    const rows=blendRows.map(({i,n,w})=>{
      const p=points[i],a=[0,0,0]
      for(const j of n)for(let k=0;k<3;k++)a[k]+=points[j][k]
      return a.map((x,k)=>p[k]+w*(x/n.length-p[k]))
    })
    for(const [j,{i}] of blendRows.entries())points[i]=rows[j]
  }
}
// 这里的原网格只有几圈稀疏截面。转腕前先细分，避免用长直边横切前臂。
const twistRows=armRest.flatMap(([x,y],i)=>y>humerus+17&&y<humerus+radius-61?[i]:[])
// 前臂先转动再顺着骨干校形。按弯曲后的真实截面量厚度，避免翻掌时长边横切肌腹。
function forearmVolume(points,base,tip){
  const axis=tip.map((v,j)=>(v-base[j])/radius)
  for(const i of shaft){
    const p=points[i],q=p.map((v,j)=>v-base[j])
    const t=q[0]*axis[0]+q[1]*axis[1]+q[2]*axis[2]
    const pressure=ease((armRest[i][1]-humerus-5)/53)*ease((radius-50-t)/29)
    if(!pressure)continue
    const across=q.map((v,j)=>v-axis[j]*t)
    const target=30.5-10.2*ease((t-42)/114)
    // 深屈时肘内侧可能接近骨轴。半径低于一半后平滑限制回弹，避免极小的横向变化被放大。
    const r=Math.hypot(...across)
    const support=r+Math.max(0,target*.5-r)**2/target
    const change=.88*pressure*(.60+.40*ease((t-20)/60))*(target/support-1)
    for(let j=0;j<3;j++)p[j]+=change*across[j]
  }
}
const shaft=armRest.flatMap(([,y],i)=>y>humerus&&y<humerus+radius-40?[i]:[])
export function armPieces(deform,hand,frame){
  const points=smooth.positions([...hand,...proximal.map(deform)]).map(p=>p.slice())
  for(const i of twistRows){
    const p=deform(armRest[i]),d=armRest[i][1]-humerus
    const k=ease((d-17)/21)*ease((radius-61-d)/16)
    points[i]=p.map((v,j)=>points[i][j]*(1-k)+v*k)
  }
  soften(points)
  forearmVolume(points,frame.joint,frame.end)
  const body=near(points),glove=far(points,handInk(points))
  glove.colors=nail;glove.digits=digits
  return {body,hand:glove}
}
