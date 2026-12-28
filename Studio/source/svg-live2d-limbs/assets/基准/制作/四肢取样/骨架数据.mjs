// 取角色两侧的同序顶点和骨架。静止帧建绑定，其余姿势用于蒙皮校正和独立复查。
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync,openSync,writeSync,closeSync} from 'node:fs'
import {actionById,elbowDemo,mirrorPose} from '../动作/poses.mjs'
import {score,mixPosture} from '../动作/score.mjs'
import {neutral} from '../动作/joints.mjs'
import {scene} from '../肢体/scene.mjs'
import {displayMesh} from '../肢体/exchange.mjs'
import {swatches} from '../肢体/finish.mjs'
import {armBones,legBones} from './控制骨.mjs'
import {armWeights,legWeights} from './权重.mjs'

const shape=process.argv[2]?JSON.parse(process.argv[2])??undefined:undefined
const folder=new URL('../临时/',import.meta.url)
mkdirSync(folder,{recursive:true})
const file=openSync(new URL('四肢坐标.f32',folder),'w')
let offset=0
function save(vertices){
  const data=new Float32Array(vertices.flat())
  assert.ok(data.every(Number.isFinite))
  const begin=offset
  offset+=writeSync(file,data)
  return begin
}
const fps=24,flex=score(elbowDemo)
const pose=(name,t=0)=>score(actionById.get(name)).at(t)
const arm=[
  ['挥手',pose('wave')],['深屈',flex.at(.46)],['伸展',flex.at(2.16)],['敬礼',pose('salute')],
  ['握拳',pose('fists')],['欢呼',pose('cheer')],['指向',pose('point')],['展臂',pose('wide')]]
const leg=[
  ['站立',neutral],['屈膝',pose('squat')],['迈步',pose('march')],['抬腿',pose('balance')],
  ['勾脚',pose('balance',1.4)],['绷脚',pose('balance',2.54)],['侧踢',pose('kick')],['收势',pose('dance')]]

function linkAnkle({skin:[shin,foot]},order){
  // 小腿末圈有时会循环换位。按脚的固定顶点编号对齐，防止形态键在同一踝口间扭转。
  const start=shin.vertices.length-foot.rim.length
  const ids=shin.vertices.slice(start).map(p=>foot.vertices.indexOf(p))
  if(ids.includes(-1)){
    // 左侧镜像后的两个对象有各自的坐标数组。
    const source=new Map(foot.rim.map(i=>[foot.vertices[i].join(','),i]))
    for(let j=0;j<ids.length;j++)ids[j]=source.get(shin.vertices[start+j].join(','))
  }
  assert.deepEqual(new Set(ids),new Set(foot.rim))
  if(order.length)order.forEach((id,j)=>{shin.vertices[start+j]=foot.vertices[id]})
  else order.push(...ids)
}
function extract(kind,side,frame,pose,order){
  const p=side==='L'?mirrorPose(pose):pose
  const model=scene(p,side,kind,'worn',shape)
  if(kind==='arm'){
    const m=displayMesh(model)
    m.name='整臂与五指'
    if(frame===0){
      m.weights=armWeights(model.skin)
      const [arm,hand]=model.skin
      m.colors=[...arm.faces.map(()=>0),...hand.colors.map(c=>c===2?13:0)]
    }
    return {meshes:[m],bones:armBones(p,side,model.bones,shape?.handSize)}
  }
  linkAnkle(model,order)
  const meshes=[...model.skin,...model.shoe]
  if(frame===0){
    const [,knee,ankle]=model.bones
    meshes.forEach(m=>{m.weights=legWeights(m,knee,ankle)})
    const raw=scene({...p,['shoe'+side]:0},side,kind,'worn',shape)
    const delta=ankle.map((v,i)=>v-raw.bones[2][i])
    meshes[1].bare=raw.skin[1].vertices.map(q=>q.map((v,i)=>v+delta[i]))
    order.forEach(i=>{meshes[1].bare[i]=meshes[1].vertices[i]})
  }
  return {meshes,bones:legBones(model)}
}
function program(kind,side,poses){
  const order=[]
  const {meshes,bones}=extract(kind,side,0,neutral,order)
  const samples=[]
  const length=fps*poses.length
  for(let i=0;i<=length;i+=4){
    const n=Math.floor(i/fps)%poses.length
    const [label,from]=poses[n],to=poses[(n+1)%poses.length][1]
    const current=mixPosture(from,to,(i%fps)/fps)
    const sample=extract(kind,side,i+1,current,order)
    const starts=sample.meshes.map((m,j)=>{
      assert.equal(m.vertices.length,meshes[j].vertices.length)
      return save(m.vertices)
    })
    samples.push({frame:1+i,label:i%fps?'':label,starts,bones:sample.bones})
  }
  return {meshes,bones,samples,kind,side:side==='R'?'L':'R',order}
}
const parts=['R','L'].flatMap(side=>[program('arm',side,arm),program('leg',side,leg)])
closeSync(file)
const colors=Object.fromEntries(Object.entries(swatches).map(([i,[color]])=>[i,color]))
Object.assign(colors,{0:'#fff0e4',1:'#fffefd',13:'#ffdfcf'})
const out={fps,frames:fps*arm.length,colors,parts}
writeFileSync(new URL('四肢骨架.json',folder),JSON.stringify(out))
console.log('四肢',parts.map(p=>[p.kind,p.side,p.meshes.length,p.bones.length,p.samples.length]),offset)
