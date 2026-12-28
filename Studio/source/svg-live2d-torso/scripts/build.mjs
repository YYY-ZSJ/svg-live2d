import {existsSync,mkdirSync,realpathSync,statSync,writeFileSync,readFileSync} from 'node:fs'
import {dirname,join,resolve,relative,isAbsolute,sep} from 'node:path'
import {execFileSync} from 'node:child_process'
import {parseArgs} from 'node:util'
import {page} from './page.mjs'
import {drawings} from './views.mjs'
import {createRig} from './rig.mjs'
import {skill,options,channels,dimensions,fromCLI,digest,json} from './options.mjs'

const str={type:'string'},flag={type:'boolean'}
const {values:args}=parseArgs({options:{out:str,pose:str,frame:str,mode:str,yaw:str,pitch:str,body:flag,measure:str,survey:str,atlas:flag,blender:str}})
if(!args.out)throw Error('请给 --out 新目录，可选 --pose 姿势.json、--frame 正整数、--mode 观察部件、--yaw 转角、--pitch 俯仰、--body、--measure 量体.json、--survey 图纸量体.json、--atlas、--blender 可执行文件')
for(const key of ['pose','frame','mode','yaw','pitch','measure','survey','blender'])if(args[key]==='')throw Error('请指定 --'+key+' 的值')

function newFolder(out){
  if(existsSync(out))throw Error('输出已存在，原目录保留。请更换 --out')
  let parent=dirname(out)
  while(!existsSync(parent)){
    if(parent===dirname(parent))throw Error('无法找到输出目录所在磁盘')
    parent=dirname(parent)
  }
  const child=relative(realpathSync(skill),realpathSync(parent))
  if(!child||(!isAbsolute(child)&&child.split(sep)[0]!=='..'))throw Error('请在技能目录外复建')
  mkdirSync(dirname(out),{recursive:true})
  mkdirSync(out)
}

const out=resolve(args.out)
const input=fromCLI(args),opts=options(input)
const executable=args.blender&&resolve(args.blender)
if(executable&&(!existsSync(executable)||!statSync(executable).isFile()))throw Error('未找到 Blender 可执行文件')
newFolder(out)
const files={}
function save(name,data){
  const path=join(out,name)
  mkdirSync(dirname(path),{recursive:true})
  writeFileSync(path,data,{flag:'wx'})
  files[name]=digest(data)
}
function record(name){files[name]=digest(readFileSync(join(out,name)))}

save('输入.json',json(input))
const measurements=dimensions(opts.size)
save('量体.json',json(measurements))
save('通道.json',json(channels(opts.size)))
save('躯干观察.html',page(opts.view,opts.size?measurements:undefined))
drawings(opts,save)
if(!opts.size){
  const seam='袖裙结构.json'
  execFileSync(process.execPath,[join(skill,'assets/基准/制作/检查/袖裙结构.mjs'),join(out,seam)],{stdio:'inherit',windowsHide:true})
  record(seam)
}
if(executable){
  createRig(out,executable,!!opts.size)
  for(const file of ['骨架/躯干.blend','骨架/独立复开.json'])record(file)
  if(!opts.size)record('骨架/衣料接触.json')
}
writeFileSync(join(out,'文件校验.json'),json(files),{flag:'wx'})
console.log('已生成',out,Object.keys(files).length,'项')
