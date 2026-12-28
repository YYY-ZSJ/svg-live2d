import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {parseArgs} from 'node:util'
import {join} from 'node:path'
import {design} from './face/drawing.mjs'
import {portrait,poses} from './face/portrait.mjs'
const local=f=>readFileSync(new URL(f,import.meta.url),'utf8')
function page(cfg){
  const imports={}
  for(const name of ['drawing','portrait','locks','features']){
    const module=local('./face/'+name+'.mjs').replaceAll("from './","from 'face/")
    imports['face/'+name+'.mjs']='data:text/javascript;base64,'+Buffer.from(module).toString('base64')
  }
  return local('../assets/脸发试摆.html').replace('IMPORTDATA',()=>JSON.stringify({imports}))
    .replace('CONTROLLER',()=>local('../assets/face.mjs').replaceAll("from './face/","from 'face/"))
    .replace('CONFIGDATA',()=>JSON.stringify(cfg).replaceAll('<','\\u003c'))
}
export function* examples(cfg){
  yield ['设计.json',JSON.stringify(cfg,null,2)+'\n']
  yield ['脸发试摆.html',page(cfg)]
  for(const [k,v] of Object.entries(poses))yield [k+'.svg',portrait(cfg,v)]
}
if(import.meta.main){
  const str={type:'string'}
  const {values:{out,design:path}}=parseArgs({options:{out:str,design:str}})
  if(!out||path==='')throw Error('用法 node face-study.mjs --out 新目录 [--design 设计.json]')
  const cfg=design(JSON.parse(path?readFileSync(path,'utf8').replace(/^\uFEFF/,''):local('../assets/潮汐.json')))
  mkdirSync(out)
  for(const [name,text] of examples(cfg))writeFileSync(join(out,name),text,{flag:'wx'})
  console.log('已生成正面练习 · '+out)
}
