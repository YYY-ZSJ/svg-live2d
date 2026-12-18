import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {parseArgs} from 'node:util'
import {createHash} from 'node:crypto'
import {scene,viewScene} from '../assets/基准/制作/肢体/scene.mjs'
import {objFile} from '../assets/基准/制作/肢体/exchange.mjs'
import {score} from '../assets/基准/制作/动作/score.mjs'
import {resolve as posture,makeSvg,sides,shots,library} from '../assets/基准/姿态.mjs'
import {stamp} from './sample.mjs'
const read=p=>readFileSync(p,'utf8')
const {values}=parseArgs({options:{dir:{type:'string'}}})
if(!values.dir)throw Error('请指定 --dir 生成目录')
const root=resolve(values.dir),load=file=>JSON.parse(read(join(root,file)))
const {pose,yaw,pitch,shape}=posture(load('姿势.json'))
const content=load('文件校验.json'),hash=data=>createHash('sha256').update(data).digest('hex')
assert.deepEqual(stamp(),JSON.parse(read(new URL('V24.json',import.meta.url))),'原版姿态或矢量投影有差异')
const keys=Object.keys(content)
assert.ok([23,103].includes(keys.length))
for(const name of keys){
  assert(!name.includes('..')&&/^(矢量\/[^/]+\.svg|立体\/[^/]+\.obj|四肢观察\.html|姿势\.json|通道\.json)$/.test(name))
  const text=read(join(root,name))
  assert.equal(hash(text),content[name],name)
  if(name.endsWith('.svg')){
    assert(text.includes('<path ')&&!/(NaN|Infinity|undefined|<image|<filter|Gradient|data:)/i.test(text),name)
  }
}
function joint(model,expected){
  const [a,b]=model.skin
  const boundary=new Set(a.vertices.map(v=>v.join(',')))
  assert.equal(b.vertices.filter(v=>boundary.has(v.join(','))).length,expected,'腕口或踝口坐标不同')
  for(const m of [...model.skin,...model.shoe]){
    assert(m.vertices.every(p=>p.length===3&&p.every(Number.isFinite)),m.name)
  }
}
function distance(a,b){return Math.hypot(...a.map((x,i)=>x-b[i]))}
function checkScale(model,kind,side){
  const original=scene(pose,side,kind)
  const names=kind==='arm'?['upperArm','forearm']:['thigh','shin']
  for(const [i,k] of names.entries()){
    const length=m=>distance(m.bones[i],m.bones[i+1])
    assert(Math.abs(length(model)/length(original)-(shape?.[k]??1))<1e-8,k+' 骨段比例')
  }
  const tip=kind==='arm'?'handSize':'footSize'
  const size=m=>Math.max(...m.skin[1].vertices.map(v=>distance(v,m.bones[2])))
  assert(Math.abs(size(model)/size(original)-(shape?.[tip]??1))<1e-8,tip+' 末端比例')
}
const svg=makeSvg(2.5)
let frames=0
for(const [side,title] of Object.entries(sides)){
  for(const [shot,label] of Object.entries(shots)){
    const type=['leg','arm'].includes(shot)?shot:'foot'
    const model=scene(pose,side,type,shot,shape)
    if(type!=='foot')checkScale(model,type,side)
    if(type==='arm')joint(model,40)
    if(type==='leg')joint(model,20)
    if(shot==='bare')assert(model.skin.length===1&&!model.shoe.length)
    if(shot==='shoe')assert(!model.skin.length&&model.shoe.length===9)
    if(shot==='apart')assert(model.skin.length===1&&model.shoe.length===9)
    const part=title+'·'+label
    assert.equal(content['矢量/'+part+'.svg'],hash(svg(model,yaw,pitch)),part)
    assert.equal(content['立体/'+part+'.obj'],hash(objFile(model.apart?viewScene(model,0,0):model)),part)
  }
  for(const clip of library){
    const timeline=score(clip)
    for(let i=0;i<=8;i++){
      const p=timeline.at(clip.duration*i/8)
      joint(scene(p,side,'arm','worn',shape),40);joint(scene(p,side,'leg','worn',shape),20)
      frames++
    }
  }
}
const report='04_验证/动态检查/独立四肢.json'
if(existsSync(join(root,report))){
  const result=load(report)
  assert.equal(result.控制骨,50);assert.equal(result.独立网格,24)
  assert.equal(result.总帧数,192);assert.equal(result.异常.length,0)
  assert(result.最大点误差毫米<.01&&result.踝口误差毫米<.01)
  assert(existsSync(join(root,'03_动画/工程/白羽星使_独立四肢.blend')))
}
console.log('V24 基准六组一致，已回读',keys.length,'项，双侧腕踝检查',frames*2,'组')
