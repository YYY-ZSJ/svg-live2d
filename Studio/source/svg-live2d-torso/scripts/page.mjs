import {readFileSync} from 'node:fs'
import {relative,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../assets/基准/制作/',import.meta.url))
const read=path=>readFileSync(path,'utf8')

// 模型台使用本地模块的固定副本。只把实际导入的代码和几何数据打包进离线页面。
function modules(){
  const imports={}
  function collect(path){
    const name='dress/'+relative(root,path).replaceAll('\\','/')
    if(Object.hasOwn(imports,name))return name
    imports[name]=null
    const source=path.endsWith('.json')?'export default '+read(path):read(path)
      .replaceAll(" with {type:'json'}",'')
      .replace(/from\s+['"](\.[^'"]+)['"]/g,(_,url)=>"from '"+collect(resolve(dirname(path),url))+"'")
    imports[name]='data:text/javascript;base64,'+Buffer.from(source).toString('base64')
    return name
  }
  collect(resolve(root,'衣装/lab.mjs'))
  return JSON.stringify({imports})
}

export function page(view,measure){
  const payload=JSON.stringify({view,measure}).replaceAll('<','\\u003c')
  return read(resolve(root,'衣装/模型台.html'))
    .replace('/* CSS */',()=>read(resolve(root,'衣装/模型台.css')))
    .replace('__INITIAL__',()=>payload)
    .replace('__MODULES__',modules)
}
