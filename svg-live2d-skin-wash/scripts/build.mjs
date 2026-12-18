import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {dirname,resolve,relative,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {register} from './register.mjs'
import {paint} from './paint.mjs'
import {renderer} from './render.mjs'
import {views} from './poses.mjs'

const here=dirname(fileURLToPath(import.meta.url))
const read=filename=>readFileSync(filename,'utf8')
const asset=name=>read(resolve(here,'../assets',name))
const safeJSON=data=>JSON.stringify(data).replaceAll('<','\\u003c')

// 按可达依赖打入本地观察页，离线打开不要求服务器、网络或第三方库。
function modules(){
  const imports={}
  function include(path){
    const name='wash/'+relative(here,path).replaceAll('\\','/')
    if(Object.hasOwn(imports,name))return name
    imports[name]=null
    const src=path.endsWith('.json')?'export default '+read(path):read(path)
      .replaceAll(" with {type:'json'}",'')
      .replace(/from\s+['"](\.[^'"]+)['"]/g,(_,url)=>"from '"+include(resolve(dirname(path),url))+"'")
    imports[name]='data:text/javascript;base64,'+Buffer.from(src).toString('base64')
    return name
  }
  for(const file of ['observe.mjs','probe.mjs'])include(join(here,file))
  return safeJSON({imports})
}

export function flatExamples(){
  const read=name=>JSON.parse(asset(name+'.json'))
  return views.flat.modes.map(([name])=>{
    const map=name==='蓝袖'?register(read('手臂'),read('对位')):read(name)
    return paint(asset(name+'.svg'),map)
  })
}
export function observation(flat){
  return asset('observe.html')
    .replace('/*STYLE*/',()=>asset('observe.css'))
    .replace('{"imports":{}}',modules)
    .replace('application/json">[]',()=> 'application/json">'+safeJSON(flat))
}

export function* images(flat){
  const render=renderer()
  for(const [kind,{title,modes}] of Object.entries(views)){
    for(const [label,yaw,pose] of modes)yield [title+'-'+label+'.svg',kind==='flat'?flat[pose]:render(kind,yaw,pose)]
  }
}
if(import.meta.main){
  const {values:{out}}=parseArgs({options:{out:{type:'string'}}})
  if(!out)throw Error('用法 node build.mjs --out 新目录')
  const dir=resolve(out)
  const flat=flatExamples()
  mkdirSync(dir)
  let count=0
  for(const [name,svg] of images(flat)){
    writeFileSync(join(dir,name),svg,{flag:'wx'})
    count++
  }
  writeFileSync(join(dir,'血色观察.html'),observation(flat),{flag:'wx'})
  console.log('已生成 '+count+' 份分层 SVG 和离线观察页 · '+dir)
}
