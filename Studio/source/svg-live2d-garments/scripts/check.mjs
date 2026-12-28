import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {parseArgs} from 'node:util'
import {pattern} from './pattern.mjs'
import {cols,cut,drape,panels,distance} from './cloth.mjs'
import {cuffSteps} from './sleeve-rim.mjs'
import {files} from './build.mjs'

const {values:{dir}}=parseArgs({options:{dir:{type:'string'}}})
if(!dir)throw Error('用法 node check.mjs --dir 输出目录')
const read=name=>readFileSync(join(dir,name),'utf8')
const data=pattern(JSON.parse(read('纸样.json')))
const base=cut(data.sleeve)
const rest=drape(data.sleeve,base,0)
const flat=panels(data.skirt,0)
const report={samples:0,rimError:0,segmentError:0,meanLengthError:0,seamError:0,files:0}
function boundaries(obj){
  const edges=new Map()
  let vertices=0
  for(const line of obj.split('\n')){
    if(line.startsWith('v '))vertices++
    if(!line.startsWith('f '))continue
    const ids=line.split(' ').slice(1).map(Number)
    assert.equal(new Set(ids).size,4)
    assert(ids.every(i=>Number.isInteger(i)&&i>0&&i<=vertices))
    for(const [i,x] of ids.entries()){
      const y=ids[(i+1)%ids.length],key=Math.min(x,y)+'/'+Math.max(x,y)
      const sign=x<y?1:-1
      const count=edges.get(key)
      if(count===undefined)edges.set(key,sign)
      else{
        assert.equal(count,-sign,'同向重边或非流形边')
        edges.set(key,0)
      }
    }
  }
  return [...edges.values()].filter(Boolean).length
}
function layers(text,order){
  let pos=-1
  for(const key of order){
    const index=text.indexOf('id="'+key+'"')
    assert(index>pos,'缺层或层序错误 '+key)
    pos=index
  }
}
for(const [name,expected] of files(data)){
  const text=read(name)
  assert(text===expected,'与复建结果不一致 '+name)
  report.files++
  if(name.endsWith('json')||name.endsWith('html'))continue
  assert(!/NaN|Infinity|undefined|<image|<filter/.test(text))
  if(name.endsWith('obj')){
    const free=flat.front.length-flat.split-1
    const expectedEdges=name.includes('广袖')?2*cuffSteps:4*(cols+free)
    assert.equal(boundaries(text),expectedEdges,'开口或侧缝错误 '+name)
  }else layers(text,name.includes('广袖')?['inside','arm','outer','piping']:['train','legs','apron','gold'])
}
function pose(t,lag){
  const {cloth,rim,length}=drape(data.sleeve,base,t,lag)
  assert.deepEqual(cloth[0],rest.cloth[0],'袖根滑移')
  let total=0
  for(const [i,p] of cloth.at(-1).entries()){
    const dist=distance(p,rim[i])
    assert(dist/base.rim.length<1e-8,'袖口与滚边分离')
    const edge=distance(p,rim[(i+1)%cuffSteps])
    total+=edge
    report.segmentError=Math.max(report.segmentError,Math.abs(edge/base.rim.edges[i]-1))
  }
  report.rimError=Math.max(report.rimError,Math.abs(total/base.rim.length-1))
  report.meanLengthError=Math.max(report.meanLengthError,Math.abs(length/base.length-1))
  const {front,back,split}=panels(data.skirt,t,lag)
  for(const key of ['front','back'])assert.deepEqual(({front,back})[key][0],flat[key][0],'腰口滑移')
  for(let j=0;j<front.length;j++)for(const i of [0,cols]){
    const d=distance(front[j][i],back[j][i])
    if(j<=split)report.seamError=Math.max(report.seamError,d)
    else assert(d>0,'开衩粘合')
  }
  report.samples++
}
for(let i=0;i<=60;i++)for(const lag of [0,-.11,.11])pose(i/60,lag)
assert(report.rimError<1e-7&&report.segmentError<.01,'周长或局部边长超差')
assert(report.seamError<1e-7&&report.meanLengthError<.01,'侧缝或纵向样本平均长度超差')
console.log(JSON.stringify(report,null,2))
