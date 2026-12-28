import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {parseArgs} from 'node:util'
import {resizeHand} from '../assets/hand/proportions.mjs'
import {decode,encode} from '../assets/hand/pose.mjs'
import {projector} from '../assets/hand/render.mjs'
import {fittedSvg} from '../assets/hand/fit.mjs'
import {motion,pair} from '../assets/lab/export.mjs'
import {template,referenceAtlas} from './atlas.mjs'
import {page} from './page.mjs'

const usage='node scripts/build.mjs --out 新目录 [--pose 双手参数.json] [--atlas]'
function produce({pose,atlas}){
  const input=pose?JSON.parse(readFileSync(pose,'utf8').replace(/^\uFEFF/,'')):{}
  const config=decode(input)
  const project=projector(resizeHand(template,config.shape))
  const files={
    '双手参数.json':encode(config),
    '双手模型台.html':page(config),
    '独立双手.svg':pair(config.poses,project),
    '独立双手.motion.json':motion(config.poses)
  }
  if(config.layout)files['肘腕定位.svg']=fittedSvg(config,project)
  if(atlas)for(const [name,svg] of Object.entries(referenceAtlas()))files['基准图册/'+name]=svg
  return files
}

function build(){
  const {values}=parseArgs({options:{
    out:{type:'string'},pose:{type:'string'},atlas:{type:'boolean'},help:{type:'boolean'}
  }})
  if(values.help)return console.log(usage)
  if(!values.out||values.pose==='')throw Error(usage)
  const out=resolve(values.out)
  if(existsSync(out))throw Error('输出目录已存在。请指定新目录以保留已有文件。')
  const files=produce(values)
  mkdirSync(out,{recursive:true})
  if(values.atlas)mkdirSync(join(out,'基准图册'))
  for(const [file,body] of Object.entries(files))writeFileSync(join(out,file),body,{flag:'wx'})
  console.log('已生成',Object.keys(files).length,'个文件。打开',join(out,'双手模型台.html'))
  if(values.atlas)console.log('已核对 V22 双手八种预设，16 张图册、384 格一致。')
}
try{build()}catch(error){console.error('生成失败',error.message);process.exitCode=1}
