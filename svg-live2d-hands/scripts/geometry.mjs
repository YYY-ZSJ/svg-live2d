import assert from 'node:assert/strict'
import {gestures} from '../assets/hand/controls.mjs'
import {handMesh} from '../assets/hand/surface.mjs'
import {frame} from '../assets/hand/frame.mjs'
import {attachment} from '../assets/hand/fit.mjs'
import {template} from './atlas.mjs'

// 连通检查使用真实四边面边线。只有前臂截面允许开放，五指都和掌心共享顶点。
function topology({vertices,faces}){
  const adj=vertices.map(()=>new Set()),edges=new Map()
  for(const face of faces)for(const [i,a] of face.entries()){
    const b=face.at(i-1),edge=Math.min(a,b)*vertices.length+Math.max(a,b)
    adj[a].add(b);adj[b].add(a)
    edges.set(edge,(edges.get(edge)||0)+1)
  }
  const seen=new Set([0])
  for(const a of seen)for(const b of adj[a])seen.add(b)
  const rim=[]
  for(const [edge,n] of edges){
    if(n===1)rim.push(Math.floor(edge/vertices.length),edge%vertices.length)
    if(n>2)throw Error('一条边连接了过多面')
  }
  if(seen.size!==vertices.length||new Set(rim).size!==20||rim.some(i=>vertices[i][0]>-37))
    throw Error('手臂开口或连续性异常')
  return {连通顶点:seen.size,四边面:faces.length,前臂开口顶点:new Set(rim).size}
}

export function scan(model=template){
  const topologyInfo=topology(model)
  const wrists=[-64,-52,-40,-28,-15,0,15,28,40,52,64]
  const tilts=[-82,-60,-40,-20,0,20,40,60,82]
  const points=template.vertices.map((v,i)=>v[0]>=-23?i:-1).filter(i=>i>=0)
  let checks=0,min=Infinity,closest
  for(const [name,gesture] of gestures)for(const wrist of wrists)for(const tilt of tilts){
    const f=frame({wrist,tilt})
    for(let turn=-180;turn<180;turn+=15){
      const pose={...gesture,wrist,tilt,turn}
      const {vertices}=handMesh(model,pose)
      for(const i of points){
        const [x,y]=vertices[i]
        const space=Math.min(f.w/2-Math.abs(x-f.x),f.h/2-Math.abs(y-f.y))
        if(space<min){min=space;closest={name,turn,wrist,tilt,i}}
      }
      checks++
    }
  }
  if(!(min>2))throw Error('手掌或手指贴近取景框边缘 '+JSON.stringify(closest))
  return {...topologyInfo,取景数:checks,最小余量:+min.toFixed(4)}
}

function vector(matrix,[x,y]){
  const [a,b,c,d,e,f]=matrix
  return [a*x+c*y+e,b*x+d*y+f]
}

// 以皮套的母版坐标检查镜像与附着，手穿过身体中线时依旧按绑定侧判定。
export function checkAnchor(side,anchor){
  const {length,matrix}=attachment(side,anchor)
  const [a,b,c,d]=matrix
  const sign=side==='L'?-1:1
  assert.equal(Math.sign(a*d-b*c),sign,'手的镜像次数不对 '+side)
  const error=(actual,target)=>Math.hypot(actual[0]-target[0],actual[1]-target[1])
  const wrist=error(vector(matrix,[0,0]),anchor.wrist)
  const elbow=error(vector(matrix,[-length,0]),anchor.elbow)
  assert(Math.max(wrist,elbow)<1e-6,'肘腕端点偏移 '+side)
  return matrix
}

export function checkLayout(side,anchor,pose,[x,y,w,h],model=template){
  const matrix=checkAnchor(side,anchor)
  const {vertices}=handMesh(model,pose)
  for(const [i,p] of vertices.entries()){
    if(template.vertices[i][0]<-23)continue
    const [u,v]=vector(matrix,p)
    if(u<x||u>x+w||v<y||v>y+h)throw Error(side+' 侧掌指超出画布，请核查 layout.viewBox 和肘腕的位置')
  }
}

export function checkDirections(){
  for(const side of ['L','R']){
    const k=side==='L'?-1:1
    const elbow=[0,0],scale=1
    for(const wrist of [[0,-220],[152*k,150],[-136*k,-85]]){
      checkAnchor(side,{elbow,wrist,scale})
    }
    const {matrix}=attachment(side,{elbow,scale,wrist:[0,-220]})
    const mesh=handMesh(template,{...gestures[1][1],turn:0,tilt:0,wrist:0})
    const tip=i=>vector(matrix,mesh.project(mesh.bones[i].joints.at(-1)))
    assert(tip(0)[0]*k<-30&&tip(2)[1]<-325,'举掌的拇指应朝内 '+side)
  }
  const expected=[[0,2,1],[-171,2,-1],[70,1,-1],[-67,1,1]]
  for(const [turn,axis,sign] of expected){
    const mesh=handMesh(template,{...gestures[0][1],turn,tilt:0,wrist:0})
    const normal=mesh.project([60,0,1])[axis]-mesh.project([60,0,0])[axis]
    assert(normal*sign>.85,'掌向有误 '+turn)
  }
}
