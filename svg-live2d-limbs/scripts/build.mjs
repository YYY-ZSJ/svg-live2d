import {readFileSync,mkdirSync,writeFileSync,cpSync,existsSync} from 'node:fs'
import {resolve,join,relative,isAbsolute,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {spawnSync} from 'node:child_process'
import {page} from './page.mjs'
import {scene,viewScene} from '../assets/基准/制作/肢体/scene.mjs'
import {objFile} from '../assets/基准/制作/肢体/exchange.mjs'
import {bodyChannels} from '../assets/基准/制作/动作/joints.mjs'
import {resolve as posture,makeSvg,shots,sides,library} from '../assets/基准/姿态.mjs'

const {values}=parseArgs({options:{out:{type:'string'},pose:{type:'string'},atlas:{type:'boolean'},blender:{type:'string'}}})
if(!values.out)throw Error('需要 --out 新目录，另可指定 --pose 文件.json、--atlas、--blender 路径')
const spec=values.pose?JSON.parse(readFileSync(values.pose,'utf8').replace(/^\uFEFF/,'')):{}
const settings=posture(spec),out=resolve(values.out)
if(existsSync(out))throw Error('请使用未占用的新目录，原目录已保留')
const blender=values.blender&&resolve(values.blender)
if(blender&&!existsSync(blender))throw Error('未找到 Blender')
const template=fileURLToPath(new URL('../assets/基准/制作/',import.meta.url))
const child=relative(template,out)
if(!child||(!isAbsolute(child)&&child.split(sep)[0]!=='..'))throw Error('输出请放在模板外')
const svg=makeSvg(2.5),manifest={}
const json=data=>JSON.stringify(data,null,2)+'\n'
function save(name,value){
  writeFileSync(join(out,name),value,{flag:'wx'})
  manifest[name]=createHash('sha256').update(value).digest('hex')
}
for(const dir of ['矢量','立体','04_验证/动态检查'])mkdirSync(join(out,dir),{recursive:true})
save('四肢观察.html',page(spec))
save('姿势.json',json({...settings,pose:spec.pose??{}}))
const channels=Object.fromEntries(Object.entries(bodyChannels).map(([id,[label,...limits]])=>{
  const side=id.at(-1)
  const title=sides[side]?sides[side]+'（画面'+label[0]+'）'+label.slice(1):label
  return [id,[title,...limits]]
}))
save('通道.json',json({通道:channels,动作:library.map(({id,title,duration})=>({id,title,duration}))}))
for(const [side,title] of Object.entries(sides)){
  for(const [shot,label] of Object.entries(shots)){
    const type=['arm','leg'].includes(shot)?shot:'foot'
    const base=title+'·'+label
    const model=scene(settings.pose,side,type,shot,settings.shape)
    save('矢量/'+base+'.svg',svg(model,settings.yaw,settings.pitch))
    save('立体/'+base+'.obj',objFile(model.apart?viewScene(model,0,0):model))
    if(!values.atlas)continue
    for(const yaw of [-135,-90,-45,0,45,90,135,180]){
      save('矢量/'+base+'·'+yaw+'度.svg',svg(model,yaw,0))
    }
  }
}
save('文件校验.json',json(manifest))
console.log('已生成',out,Object.keys(manifest).length,'项')
if(blender){
  cpSync(template,join(out,'制作'),{recursive:true})
  mkdirSync(join(out,'03_动画/工程'),{recursive:true})
  function run(cmd,args){
    const result=spawnSync(cmd,args,{cwd:out,stdio:'inherit',windowsHide:true})
    if(result.status!==0)throw result.error??Error('中断于 '+args.at(-1))
  }
  run(process.execPath,['制作/四肢取样/骨架数据.mjs',json(settings.shape??null)])
  for(const file of ['四肢取样/四肢工程','检查/独立四肢']){
    run(blender,['--background','--factory-startup','--disable-autoexec','--python-exit-code','1','-P','制作/'+file+'.py'])
  }
}
