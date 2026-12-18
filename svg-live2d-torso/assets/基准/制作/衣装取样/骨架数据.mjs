// 在新建的骨架目录输出校正与复核共用的逐点目标。
import {readFileSync,writeFileSync,openSync,writeSync,closeSync} from 'node:fs'
import {join} from 'node:path'
import {measure} from '../衣装/measure.mjs'
import assert from 'node:assert/strict'
import {mixPosture} from '../动作/score.mjs'
import {eachSide} from '../动作/joints.mjs'
import {linkAnkle} from '../四肢取样/固定踝口.mjs'
import {floorY} from '../衣装/fit.mjs'
import {assembly} from '../衣装/scene.mjs'
import {fittings} from '../衣装/poses.mjs'
import {tones} from '../衣装/vector.mjs'
import {clothNormals} from '../衣装/export.mjs'
import {weights} from './蒙皮.mjs'
import {skeleton} from './驱动骨.mjs'

const work=process.argv[2]
const options=JSON.parse(readFileSync(join(work,'../输入.json'),'utf8'))
const size=measure(options.measure),bodyOnly=!!size
const poseModel=pose=>assembly(pose,bodyOnly?'form':'fit',size)
const fps=24,frames=fps*fittings.length
const samples=[],orders={L:[],R:[]}
const base=poseModel(fittings[0].pose)
const ground=([x,y,z])=>[x,y-floorY,z]
const binding=weights(base,skeleton(base,bodyOnly),bodyOnly)
const smooth=clothNormals(base.parts)
const meshes=base.parts.map((part,i)=>{
  const {name,group,vertices,faces,color,colors}=part
  const normals=part.sourceIds&&smooth.get(part)?.map((v,k)=>part.sourceIds[k]===undefined?[0,0,0]:v)
  return {name,group,vertices:vertices.map(ground),faces,color,colors,weights:binding[i],normals}
})
const file=openSync(join(work,'衣装坐标.f32'),'w')
let offset=0
function write(model,i){
  const sample=model.parts[i],mesh=meshes[i]
  assert.equal(sample.name,mesh.name)
  assert.equal(mesh.vertices.length,sample.vertices.length)
  assert.equal(mesh.faces.length,sample.faces.length)
  const xyz=Float32Array.from(sample.vertices.flatMap(ground))
  assert.ok(xyz.every(Number.isFinite),sample.name)
  const begin=offset
  offset+=writeSync(file,xyz)
  return begin
}
// 每四帧校正一次。肘或掌面快速转向时，在区间中点补一帧，避免手指切过袖口。
function poseAt(i){
  const k=Math.floor(i/fps)%fittings.length
  return mixPosture(fittings[k].pose,fittings[(k+1)%fittings.length].pose,i%fps/fps)
}
function fast(i){
  const a=poseAt(i-2),b=poseAt(i+2)
  return eachSide.some(s=>Math.abs(a['elbow'+s]-b['elbow'+s])>24||
    Math.abs(a['palmTurn'+s]-b['palmTurn'+s])>38)
}
for(let i=0;i<=frames;i+=2){
  if(i%4&&!fast(i))continue
  const current=fittings[Math.floor(i/fps)%fittings.length]
  const model=poseModel(poseAt(i))
  if(!bodyOnly)for(const s of eachSide)linkAnkle({skin:model.parts.filter(p=>p.group==='leg'+s)},orders[s])
  const bones=skeleton(model,bodyOnly).map(([name,parent,a,b,guide])=>[name,parent,ground(a),ground(b),guide])
  const starts=meshes.map((_,j)=>write(model,j))
  samples.push({frame:i+1,label:i%fps?'':current.label,bones,starts})
}
closeSync(file)
const colors=Object.fromEntries(Object.entries(tones).map(([id,p])=>[id,p[0]]))
const data={fps,frames,bodyOnly,colors,meshes,samples,orders}
writeFileSync(join(work,'衣装骨架.json'),JSON.stringify(data))
console.log('试穿',meshes.length,'控制骨',samples[0].bones.length,'姿势',samples.length,'大小',offset)
