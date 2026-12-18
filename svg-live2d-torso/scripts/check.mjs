import {survey} from './survey.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {options,read,digest,json,channels} from './options.mjs'
import {structure} from './structure.mjs'
import {checkRig} from './rig.mjs'
import {baseline} from './baseline.mjs'
import {drawings} from './views.mjs'
import {page} from './page.mjs'
import {stationTable} from '../assets/基准/制作/衣装/measure.mjs'

const {values}=parseArgs({options:{dir:{type:'string'}}})
if(!values.dir)throw Error('请指定 --dir 复建目录')
const root=resolve(values.dir)
const manifest=read(join(root,'文件校验.json'))
const verified=new Set()
function verify(file,generated){
  const bytes=readFileSync(join(root,file)),hash=digest(bytes)
  assert.equal(hash,manifest[file],'文件被修改 · '+file)
  if(generated!==undefined)assert.equal(hash,digest(generated),'从输入复算后不一致 · '+file)
  if(file.endsWith('.svg')){
    const svg=bytes.toString('utf8')
    assert.ok(svg.includes('<path')&&!/NaN|Infinity|<image\b|data:image|<foreignObject|<script/.test(svg),file)
    const ids=[...svg.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])
    assert.equal(ids.length,new Set(ids).size,'重复图层编号 · '+file)
    for(const m of svg.matchAll(/(?:href="#|url\(#)([\w-]+)/g))assert.ok(ids.includes(m[1]),'失效引用 '+m[1])
  }
  verified.add(file)
  return bytes
}

// 直接换算回用户图纸，避免序列化和重建共享同一个比例错误。
function verifySurvey({marks,centers,slices},table,rig){
  const unit=(marks.at(-1)-marks[0])/(table.heights.at(-1)-table.heights[0])
  const toY=y=>marks[0]+(y-table.heights[0])*unit
  const residuals=table.heights.map((y,i)=>toY(y)-marks[i])
  for(const [name,i,diameter] of [['肩窝',1,0],['髋心',3,1]]){
    const {L,R}=rig[name]
    residuals.push(toY(L[1])-marks[i],toY(R[1])-marks[i])
    if(centers)residuals.push((R[0]-L[0])*unit-centers[diameter])
    const row=slices.find(s=>s[0]===marks[i])
    if(row){
      const [,w,d,z]=table.levels.find(s=>s[0]===(i===1?447:798))
      residuals.push(w*2*unit-row[1],(z-d)*unit-row[2],(z+d)*unit-row[3])
    }
  }
  const max=Math.max(...residuals.map(Math.abs))
  assert(max/unit<.00001,'图纸肩髋或纵向高度不一致')
  return {回读值数:residuals.length,图纸单位最大偏差:max}
}

const input=JSON.parse(verify('输入.json')),settings=options(input)
if(input.survey)assert.deepEqual(survey(input.survey),input.measure,'图纸量体回读不一致')
const {size,view}=settings
const output=JSON.parse(verify('量体.json'))
const rows=size?size.rows.map(row=>row.slice(0,4)):stationTable
assert.deepEqual(output.levels,rows,'量体表和输入不一致')
if(size){
  for(const line of input.measure.levels){
    assert.deepEqual(output.levels.find(row=>row[0]===line[0]),line,'实测站位应原样保留')
  }
  assert.equal(output.shoulderHalf,size.shoulderHalf)
  assert.equal(output.hipHalf,size.hipHalf)
  assert.deepEqual(output.heights,size.heights)
}
verify('通道.json',json(channels(size)))
verify('躯干观察.html',page(view,size?output:undefined))
drawings(settings,verify)
const report={V26对照:baseline(),当前结构:structure(settings)}
if(input.survey)report.图纸对位=verifySurvey(input.survey,output,JSON.parse(verify('接点.json')))
if(!size){
  const seam=JSON.parse(verify('袖裙结构.json'))
  assert.ok(seam.开放袖口数===2&&seam.每侧袖口自由边===72&&seam.接缝数===2&&seam.每道接缝点===33)
  assert.ok(seam.下缘高度最大偏移<1e-7&&seam.缝边法线与底色一致)
  report.衣装={开放袖口:seam.开放袖口数,侧摆接缝:seam.接缝数}
}
if(input.blender){
  verify('骨架/躯干.blend')
  verify('骨架/独立复开.json')
  if(!size)verify('骨架/衣料接触.json')
  report.Blender=checkRig(join(root,'骨架'),!!size)
}
assert.deepEqual([...verified].sort(),Object.keys(manifest).sort(),'文件清单有误')
report.回读文件数=verified.size
report.转面数量=[...verified].filter(s=>s.startsWith('八视图/')).length
console.log(json(report))
