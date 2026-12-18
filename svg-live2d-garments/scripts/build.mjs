import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {pattern} from './pattern.mjs'
import {cut,drape,panels} from './cloth.mjs'
import {sleeveSvg,skirtSvg} from './ink.mjs'
import {sleeveObj,skirtObj} from './mesh.mjs'

const local=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const asset=name=>local('../assets/'+name)
function offline(data){
  const imports={}
  for(const key of ['sleeve-rim','cloth','ink','pattern']){
    const name='./'+key+'.mjs'
    const module=local(name).replaceAll("from './","from 'cloth/")
    imports['cloth/'+key+'.mjs']='data:text/javascript;base64,'+Buffer.from(module).toString('base64')
  }
  return asset('摆动.html')
    .replace('IMPORTDATA',()=>JSON.stringify({imports}))
    .replace('CONTROLLER',()=>asset('observe.mjs').replaceAll("from './","from 'cloth/"))
    .replace('PATTERNDATA',()=>JSON.stringify(data).replaceAll('<','\\u003c'))
}
export function* files(data){
  yield ['纸样.json',JSON.stringify(data,null,2)+'\n']
  const base=cut(data.sleeve)
  for(const [name,t] of [['01_放下',0],['02_平举',.5],['03_抬起',1]]){
    const arm=drape(data.sleeve,base,t),skirt=panels(data.skirt,t)
    yield [name+'_广袖.svg',sleeveSvg(data,arm,t)]
    yield [name+'_裙片.svg',skirtSvg(data,skirt,t)]
    yield [name+'_广袖.obj',sleeveObj(arm,t)]
    yield [name+'_裙片.obj',skirtObj(skirt)]
  }
  yield ['衣装试摆.html',offline(data)]
}
if(import.meta.main){
  const str={type:'string'}
  const {values:{out,pattern:file}}=parseArgs({options:{out:str,pattern:str}})
  if(!out||file==='')throw Error('用法 node build.mjs --out 新目录 [--pattern 纸样.json]')
  const data=pattern(JSON.parse(file?readFileSync(file,'utf8').replace(/^\uFEFF/,''):asset('霁蓝广袖.json')))
  mkdirSync(resolve(out))
  for(const [name,text] of files(data))writeFileSync(join(out,name),text,{flag:'wx'})
  console.log('已生成独立袖管和前后裙片 · '+resolve(out))
}
