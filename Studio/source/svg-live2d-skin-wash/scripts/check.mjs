import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import baseline from './V28.json' with {type:'json'}
import {paints,alphaAt} from './layers.mjs'
import {images,observation,flatExamples} from './build.mjs'
import {register} from './register.mjs'
import {paint} from './paint.mjs'
import {knee,elbow,kneeWidth,elbowWidth} from './v28/肢体/joint-ink.mjs'
import {pigment} from './v28/手模/knuckles.mjs'
import {volume} from './v28/衣装/contour.mjs'

const {values:{dir}}=parseArgs({options:{dir:{type:'string'}}})
if(!dir)throw Error('用法 node check.mjs --dir 已生成目录')
const asset=name=>readFileSync(new URL('../assets/'+name,import.meta.url),'utf8')
const digest=s=>createHash('sha256').update(s).digest('hex')

function fields(){
  assert.deepEqual(paints,baseline.paints,'单层配色变化')
  for(const style of Object.values(paints)){
    const a=Number(style['fill-opacity'])
    assert.equal(alphaAt(a,0),0)
    assert.equal(alphaAt(a,1),a)
    assert.ok(Math.abs(alphaAt(a,2)-(1-(1-a)**2))<1e-7)
  }
  for(const bend of [0,.5,1]){
    const f={bend,stretch:1+bend*.25}
    const k=(u,v,w)=>knee(u*kneeWidth,v*kneeWidth,w*kneeWidth,f)
    const e=(u,v,w)=>elbow(u*elbowWidth,v*elbowWidth,w*elbowWidth,f)
    for(const s of [-1,1]){
      assert.ok(k(s*.53,.5,1)>k(0,.5,1)+6,'髌骨中央应留亮')
      assert.ok(e(s*.48,0,-1)>e(0,0,-1)+2,'肘尖两侧失去层次')
    }
    assert.ok(k(0,0,-1)>k(0,0,1),'膝窝应区分正反面')
    assert.ok(e(-.12,0,1)>e(0,0,-1),'肘窝转折不足')
    const first=pigment(0,0,6,f)
    assert.ok(first>pigment(0,0,6,{...f,distal:true}),'远端指节太重')
  }
  assert.ok(volume(42,542,50)>volume(42,510,50),'胸廓下缘应强于肌腹')
  assert.ok(volume(48,478,-40)>volume(48,478,40),'肩胛位置错误')
  assert.ok(volume(42,542,50,true)<0&&volume(42,542,-40,true)===0,'衣料材质混入皮肤')
}

function flatGuards(){
  const svg=asset('指段.svg'),cfg=JSON.parse(asset('指段.json')).regions[0]
  const run=mods=>paint(svg,{regions:[{...cfg,...mods}]})
  assert.throws(()=>run({allow:undefined}),/白名单/)
  assert.throws(()=>run({allow:'hand'}),/必须独立/)
  assert.throws(()=>run({marks:[{kind:'mcp'}]}),/掌指关节/)
  assert.throws(()=>run({clip:'missing'}),/未找到/)
  assert.throws(()=>run({pitch:0}),/步长/)
  assert.throws(()=>run({material:'cloth'}),/衣物/)
  assert.throws(()=>run({marks:[{...cfg.marks[0],axis:[0,0]}]}),/方向长度/)
  assert.throws(()=>paint(svg+svg,{regions:[cfg]}),/重复/)
  assert.ok(run({}).includes('href="#indexAllowed"'),'指段白名单缺失')
}

function verify(svg,file){
  assert.doesNotMatch(svg,/NaN|Infinity|undefined|<image\b|<filter\b|<script\b|<!--wash:|href="(?!#)/,file)
  const ids=[...svg.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])
  assert.equal(new Set(ids).size,ids.length,'ID 重复 '+file)
  for(const [,key] of svg.matchAll(/(?:href="#|url\(#)([^")]+)/g))assert.ok(ids.includes(key),'断开的引用 '+key)
  const payload={}
  for(const [,tag,kind,body] of svg.matchAll(/<g ([^>]*data-wash="(\w+)"[^>]*)>(.*?)<\/g>/gs)){
    assert.match(tag,/fill-rule="evenodd"/)
    assert.match(tag,/fill-opacity="[\d.]+"/)
    assert.doesNotMatch(tag,/\sopacity=/)
    const paths=[...body.matchAll(/ d="([^"]+)"/g)].map(m=>m[1]==='M0 0'?'':m[1])
    assert.ok(paths.length===14&&paths.some(Boolean),'色阶缺失 '+file)
    for(const path of paths)if(path){
      assert.match(path,/^(M[^MZ]+Z)+$/,'曲线未闭合 '+file)
    }
    payload[kind]=paths
  }
  assert.ok(Object.keys(payload).length,'空白样例 '+file)
  if(baseline.signatures[file]){
    assert.equal(digest(JSON.stringify(payload)),baseline.signatures[file],'与 V28 色阶不同 '+file)
    return 1
  }
  return 0
}

function registration(){
  const map=JSON.parse(asset('手臂.json')),spec=JSON.parse(asset('对位.json'))
  const copy=register(map,spec),[arm,arcs]=copy.regions
  const [{center,axis}]=arm.marks
  assert.deepEqual(center,spec.target[0])
  assert(Math.abs(axis[0]*77+axis[1]*47)<1e-9&&axis[1]>0)
  assert.equal(arm.clip,'nearArm')
  assert(arcs.marks[0].bow>0)
  const back=register(copy,{source:spec.target,target:spec.source,mirror:true})
  for(const [i,{marks}] of map.regions.entries())for(const [j,m] of marks.entries()){
    for(const [key,v] of Object.entries(m)){
      const value=back.regions[i].marks[j][key]
      if(typeof v==='number')assert(Math.abs(value-v)<1e-9)
      if(Array.isArray(v))v.forEach((x,k)=>assert(Math.abs(x-value[k])<1e-9))
    }
  }
  assert.throws(()=>register(map,{...spec,target:[[1,1],[1,1]]}),/重合/)
  assert.throws(()=>register(map,{...spec,overrides:{missing:{}}}),/找不到/)
}
fields()
registration()
flatGuards()
const flat=flatExamples()
let samples=0,matched=0
for(const [file,expected] of images(flat)){
  const svg=readFileSync(resolve(dir,file),'utf8')
  assert.ok(svg===expected,'与重建结果不同 '+file)
  matched+=verify(svg,file)
  samples++
}
assert.equal(matched,Object.keys(baseline.signatures).length)
assert.equal(samples-matched,flat.length)
const html=readFileSync(resolve(dir,'血色观察.html'),'utf8')
assert.ok(html===observation(flat),'离线观察页与当前版本不同')
console.log(JSON.stringify({samples,matched,flat:flat.length,offline:digest(html)},null,2))
