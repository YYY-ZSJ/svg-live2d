import {readFileSync} from 'node:fs'
import {relative,resolve,dirname,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../assets/基准/',import.meta.url))
const read=name=>readFileSync(name,'utf8')

// 从真正引用的入口收集同一套网格与投影，不嵌入播放器、原画或贴图。
export function page(input){
  const imports={}
  function include(file){
    const key='rig/'+relative(root,file).split(sep).join('/')
    if(Object.hasOwn(imports,key))return key
    if(key.includes('../'))throw Error('模块不在模板目录内')
    imports[key]=''
    const source=file.endsWith('.json')?'export default '+read(file):read(file)
      .replaceAll(" with {type:'json'}",'')
      .replace(/from\s*['"](\.[^'"]+)['"]/g,(_,name)=>"from '"+include(resolve(dirname(file),name))+"'")
    imports[key]='data:text/javascript;base64,'+Buffer.from(source).toString('base64')
    return key
  }
  const entry=include(resolve(root,'观察.mjs'))
  return read(resolve(root,'观察.html')).replace('__MAP__',()=>JSON.stringify({imports}))
    .replace('__INPUT__',()=>JSON.stringify(input).replaceAll('<','\\u003c')).replace('__ENTRY__',()=>entry)
}
