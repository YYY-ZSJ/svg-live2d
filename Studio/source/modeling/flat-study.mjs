// 批量换稿时使用同一套对位与绘制函数。带走源图与参数后可在另一目录复核。
import {readFileSync,writeFileSync,existsSync,mkdirSync,copyFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {register} from '../svg-live2d-skin-wash/scripts/register.mjs'
import {paint} from '../svg-live2d-skin-wash/scripts/paint.mjs'

const source='06_血色.svg',marks='06_血色.json',fit='06_对位.json'
const files=[source,marks,fit]
function present(dir){return files.filter(f=>existsSync(join(dir,f)))}
export function hasArtwork(dir){
  const found=present(dir)
  if(!found.length)return false
  if(!found.includes(source)||!found.includes(marks))throw Error('需同时提供 '+source+' 和 '+marks+'，对位文件可选')
  return true
}
export function rebuild(dir,input,prior){
  if(!prior){
    mkdirSync(dir)
    for(const f of present(input))copyFileSync(join(input,f),join(dir,f))
  }
  const read=f=>readFileSync(join(dir,f),'utf8')
  const json=f=>JSON.parse(read(f).replace(/^\uFEFF/,''))
  const inputs=present(dir)
  const digests=Object.fromEntries(inputs.map(f=>[f,createHash('sha256').update(read(f)).digest('hex')]))
  if(prior&&JSON.stringify(digests)!==JSON.stringify(prior.inputs))throw Error('血色原图或输入参数改变')
  const map=inputs.includes(fit)?register(json(marks),json(fit)):json(marks)
  const svg=paint(read(source),map)
  const outputs={'绘制标记.json':JSON.stringify(map,null,2)+'\n','局部血色.svg':svg}
  for(const [file,body] of Object.entries(outputs)){
    if(!prior)writeFileSync(join(dir,file),body,{flag:'wx'})
    if(read(file)!==body)throw Error('血色输出与重算结果不一致 '+file)
  }
  const report='平稿 · '+map.regions.length+' 个区域，输入与输出回读一致'
  console.log(report)
  return {source:marks,inputs:digests,report}
}
