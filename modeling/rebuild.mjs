// 批量调用技能自带入口。独立技能不依赖这个文件。
import tools from './tools.json' with {type:'json'}
import {parseArgs} from 'node:util'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
const str={type:'string'},flag={type:'boolean'}
const {values:o}=parseArgs({options:{out:str,check:str,all:flag,full:flag,blender:str,only:str,input:str,help:flag}})
const tasks=[
  ...tools.map(({folder,skill,input=[]})=>[folder,skill,...input]),
  ['07_整装基准','svg-live2d-torso'],
  ['08_短袖','svg-live2d-garments','pattern','松露短袖.json'],
  ['09_异色脸发','svg-live2d','design','木槿.json'],
  ['10_掌面基准','svg-live2d-hands','pose','example.json'],
  ['11_肢体基准','svg-live2d-limbs','pose','示例姿势.json']
]
function run(file,args){
  const {error,status,stdout,stderr}=spawnSync(process.execPath,[file,...args],{
    encoding:'utf8',maxBuffer:8*1024*1024,windowsHide:true,stdio:['ignore','pipe','pipe']})
  if(error)throw error
  process.stdout.write(stdout)
  if(status!==0){
    const reason=stderr.split(/\r?\n/).find(l=>/^(?:\w*Error\b|生成失败|检查失败)/.test(l))
    throw Error(reason||stderr.trim()||'子任务异常退出')
  }
  if(stderr)process.stderr.write(stderr)
  return stdout.trim()
}
function execute([name,id,key,input],root){
  const face=id==='svg-live2d'
  const home=fileURLToPath(new URL('../'+id+'/',import.meta.url))
  const script=f=>join(home,'scripts',f+'.mjs')
  const external=o.input?join(o.input,name+'.json'):null
  const custom=external&&existsSync(external)
  const dir=join(root,name)
  const blender=o.blender?['--blender',o.blender]:[]
  const baseline=name.startsWith('10_')||name.startsWith('07_')||name.startsWith('11_')
  const src=custom?external:input&&join(home,'assets',input)
  const opt=key?['--'+key,src]:[]
  if(id==='svg-live2d-limbs'||id==='svg-live2d-torso'){
    opt.push('--atlas')
    if(!baseline)opt.push(...blender)
  }else if(id==='svg-live2d-hands'&&baseline)opt.push('--atlas')
  console.log('【'+name+'】')
  if(!o.check)run(script(face?'face-study':'build'),['--out',dir,...opt])
  const checks=['--dir',dir]
  if(id==='svg-live2d-hands'){
    if(o.full)checks.push('--full')
    checks.push(...blender)
  }
  const report=run(script(face?'check-face':'check'),checks)
  return {name,skill:id,source:custom?name+'.json':(input??'内置'),report:report.replaceAll(dir,'.')}
}
const flat='06_血色'
function suppliedTasks(cases,dir,hasArtwork){
  const chosen=[]
  for(const [name,,key] of cases){
    if(name===flat){
      if(hasArtwork(dir))chosen.push(name)
      continue
    }
    if(!existsSync(join(dir,name+'.json')))continue
    if(!key||Number(name.slice(0,2))>5)throw Error(name+' 是固定对照任务')
    chosen.push(name)
  }
  if(!dir||!chosen.length)throw Error('没有与所选任务对应的参数。按 01_脸发.json 至 06_血色.json 命名，血色另需同名 SVG')
  return chosen
}
async function main(){
  if(o.help){
    console.log('node modeling/rebuild.mjs --out 新目录 [--all | --only 01_脸发] [--input 角色目录] [--full] [--blender 可执行程序]\n--input 按 01_脸发.json 至 06_血色.json 读取。血色另附同名 SVG，可选 06_对位.json。缺项沿用对应的内置练习。\nnode modeling/rebuild.mjs --check 已生成的目录\n可选任务 '+tasks.map(t=>t[0]).join('、'))
    return
  }
  if(!!o.out===!!o.check)throw Error('请指定 --out 新目录 或 --check 旧目录')
  if(o.check&&(o.only||o.input||o.all))throw Error('回读依据复建记录，不需要选择任务和输入')
  if(o.only&&o.all)throw Error('只选 --only 或 --all')
  const root=resolve(o.out||o.check),log=join(root,'复建记录.json')
  const prior=o.check?JSON.parse(readFileSync(log,'utf8')).items:null
  let cases=o.all?tasks:tasks.slice(0,tools.length)
  if(prior)cases=prior.map(t=>tasks.find(x=>x[0]===t.name))
  if(o.only)cases=tasks.filter(x=>x[0]===o.only)
  if(!cases.length||cases.includes(undefined))throw Error('找不到任务，使用 --help 查看')
  const previous=prior?.find(t=>t.name===flat&&t.inputs)
  const needsFlat=previous||(o.input!==undefined&&cases.some(t=>t[0]===flat))
  const artwork=needsFlat?await import('./flat-study.mjs'):null
  const chosen=o.input===undefined?[]:suppliedTasks(cases,o.input,artwork?.hasArtwork)
  if(chosen.length)console.log('自定义任务 '+chosen.join('、')+'。其余任务沿用相应示例。')
  if(o.out){
    if(existsSync(root))throw Error('输出目录已存在，请指定新目录，原结果未覆盖')
    mkdirSync(root)
  }
  const items=cases.map(t=>{
    if(t[0]!==flat||!(previous||chosen.includes(flat)))return execute(t,root)
    console.log('【'+flat+'】')
    return {name:flat,skill:'svg-live2d-skin-wash',...artwork.rebuild(join(root,flat),o.input,previous)}
  })
  if(o.out)writeFileSync(log,JSON.stringify({node:process.version,items},null,2)+'\n',{flag:'wx'})
  console.log('完成 '+items.length+' 项。'+root)
}
try{await main()}catch(error){console.error('复建未通过 · '+error.message);process.exitCode=1}
