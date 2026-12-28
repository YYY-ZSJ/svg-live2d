// 以八视图的同一站姿量取缝边、裙长与可透底的区间，单位沿用角色母版。
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {assembly} from '../衣装/scene.mjs'
import {clothNormals} from '../衣装/export.mjs'
import {fittings} from '../衣装/poses.mjs'
import {cuffSteps} from '../衣装/sleeves.mjs'
import {focus,orient} from '../衣装/vector.mjs'
import {sideName} from '../衣装/surface.mjs'

const model=assembly({},'fit')
const lookup=parts=>new Map(parts.map(m=>[m.name,m]))
const pieces=lookup(model.parts)
const seamSize=33

// 开放袖口的每条边只属于一个面。腰间的长侧摆继续与翻褶共用缝点。
function checkRim(cloth,side){
  assert(!cloth.has(side+'袖后尖摆')&&!cloth.has(side+'袖口衬里'))
  const mesh=cloth.get(side+'广袖')
  assert.equal(mesh.blankBack,11)
  const first=mesh.vertices.length-cuffSteps,counts=new Uint8Array(cuffSteps)
  for(const face of mesh.faces)for(const [i,a] of face.entries()){
    const b=face[(i+1)%face.length]
    if(a<first||b<first)continue
    const start=(a-first+1)%cuffSteps===b-first?a:b
    counts[start-first]++
  }
  assert(counts.every(n=>n===1),side+'袖口必须完整且敞开')
  assert(cloth.has(side+'袖口滚边')&&cloth.has(side+'内卷边'))
}
function checkStitches(parts){
  const cloth=lookup(parts),normals=clothNormals(parts)
  for(const side of ['角色左','角色右']){
    checkRim(cloth,side)
    const upper=cloth.get(side+'瀑布翻裙'),lower=cloth.get(side+'星纹长摆')
    const start=upper.vertices.length-seamSize
    assert.equal(upper.color,lower.color)
    assert.ok(upper.backColors.slice(1-seamSize).every(c=>c===lower.color))
    assert.deepEqual(normals.get(upper).slice(start),normals.get(lower).slice(0,seamSize))
    for(let n=0;n<seamSize;n++){
      assert.equal(upper.sourceIds[start+n],lower.sourceIds[n])
      const delta=upper.vertices[start+n].map((v,i)=>v-lower.vertices[n][i])
      assert.ok(Math.hypot(...delta)<1e-7,side+'侧摆接缝')
    }
  }
}
// 取水平线与每个四边形的交点，避免遗漏跨过取样高度的三角边。
function range(m,height,k){
  const xs=[]
  for(const face of m.faces)for(let i=0;i<face.length;i++){
    const a=m.vertices[face[i]],b=m.vertices[face[(i+1)%face.length]]
    if((a[1]<=height)===(b[1]<=height))continue
    xs.push(k*(a[0]+(b[0]-a[0])*(height-a[1])/(b[1]-a[1])))
  }
  assert.ok(xs.length,m.name)
  return [Math.min(...xs),Math.max(...xs)]
}
function openings(k){
  const name=sideName(k)
  const at=(key,y)=>range(pieces.get(key),y,k)
  const lower=[1220,1232,1250].map(y=>at(name+'星纹长摆',y)[0]-at('后裙长幅',y)[1])
  assert.ok(Math.min(...lower)>25,name+'开口不足')
  return {方位:name,侧摆与后裙:lower.map(Math.round)}
}
const levels=['环形腰封','角色左广袖','角色右广袖','前裙','背幅短披帛','后裙长幅','角色左星纹长摆','角色右星纹长摆']
const hemY=m=>Math.max(...m.vertices.map(v=>v[1]))
const hem=levels.map(key=>hemY(pieces.get(key)))
assert.ok(hem.every((y,i)=>i===0||y>=hem[i-1]-.05))
let drift=0
for(let i=0;i<8;i++){
  const {parts}=orient(model,-45*i,0,'fit')
  checkStitches(parts)
  const view=lookup(parts)
  for(const [n,key] of levels.entries())drift=Math.max(drift,Math.abs(hemY(view.get(key))+focus.fit-hem[n]))
}
assert.ok(drift<1e-7)
for(const {pose} of fittings)checkStitches(assembly(pose,'fit').parts)
const report={视角数:8,试穿姿势:fittings.length,接缝数:2,每道接缝点:seamSize,开放袖口数:2,每侧袖口自由边:cuffSteps,缝边法线与底色一致:true,
  母版下缘:Object.fromEntries(levels.map((key,i)=>[key,+hem[i].toFixed(2)])),下缘高度最大偏移:drift,
  正投影间距:[-1,1].map(openings)}
writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n',{flag:'wx'})
