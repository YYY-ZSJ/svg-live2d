import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseArgs} from 'node:util'
import {join} from 'node:path'
import {examples} from './face-study.mjs'
import {portrait} from './face/portrait.mjs'
import {design} from './face/drawing.mjs'
const {values:{dir}}=parseArgs({options:{dir:{type:'string'}}})
if(!dir)throw Error('用法 node check-face.mjs --dir 输出目录')
const read=name=>readFileSync(join(dir,name),'utf8')
const cfg=design(JSON.parse(read('设计.json')))
for(const [name,text] of examples(cfg))assert(read(name)===text,'复建不一致 '+name)
function check(p){
  const svg=portrait(cfg,p)
  assert(!/NaN|Infinity|undefined|<image|<filter|data:/.test(svg))
  const ids=[...svg.matchAll(/ id="([^"]+)"/g)].map(m=>m[1])
  assert.equal(ids.length,new Set(ids).size)
  for(const [,id] of svg.matchAll(/url\(#([^)]+)\)/g))assert(ids.includes(id))
  for(const side of ['left','right']){
    for(const name of ['iris','aperture'])assert.equal(ids.includes('eye_'+side+'_'+name),p.blink<.999)
    assert(ids.includes('eye_'+side+'_brow'))
  }
  assert.equal(ids.includes('mouth_opening'),p.open>=.02)
  assert(ids.indexOf('back_hair')<ids.indexOf('face')&&ids.indexOf('face')<ids.indexOf('front_hair'))
}
let n=0
for(const turn of [-1,0,1])for(const lag of [-1,0,1])for(const nod of [-1,0,1]){
  for(const gaze of [-1,1])for(const blink of [0,.5,1])for(const open of [0,.5,1]){
    check({turn,lag,nod,gaze,blink,open,round:open,smile:gaze})
    n++
  }
}
assert.throws(()=>portrait(cfg,{blink:1.1}))
assert.throws(()=>design({...cfg,eyeSpacing:1000}))
console.log('检查通过 · 6 份 SVG 与离线试摆页，'+n+' 组通道组合')
