import {readFileSync,readdirSync} from 'node:fs'
import {encode} from '../assets/hand/pose.mjs'
const folder=new URL('../assets/',import.meta.url)
const read=file=>readFileSync(new URL(file,folder),'utf8')
const data=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64')

// 页面以 file:// 离线打开。import map 中只有 JS 和网格数据，SVG 保留纯路径。
function modules(){
  const imports={'studio/hand-shape.mjs':data('export default '+read('hand/shape.json'))}
  for(const dir of ['hand/','lab/']){
    for(const file of readdirSync(new URL(dir,folder)).sort()){
      if(!file.endsWith('.mjs'))continue
      const key='studio/hand-'+file
      if(Object.hasOwn(imports,key))throw Error('预览模块重名 '+file)
      const code=read(dir+file).replaceAll("from '../hand/","from 'studio/hand-").replaceAll("from './","from 'studio/hand-")
      imports[key]=data(code)
    }
  }
  return {imports}
}
export function page(config){
  return read('lab/模型台.html')
    .replace('/* CSS */',()=>read('lab/模型台.css'))
    .replace('__MODULES__',()=>JSON.stringify(modules()))
    .replace('__INPUT__',()=>encode(config).replaceAll('<','\\u003c'))
}
