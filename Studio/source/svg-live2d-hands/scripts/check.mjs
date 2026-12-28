import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {parseArgs} from 'node:util'
import {referenceAtlas,template,verifyTemplates} from './atlas.mjs'
import {checkDirections,checkLayout,scan} from './geometry.mjs'
import {collisions} from './collisions.mjs'
import {resizeHand} from '../assets/hand/proportions.mjs'
import {decode,encode,roles} from '../assets/hand/pose.mjs'
import {handPose} from '../assets/hand/controls.mjs'
import {paths,projector} from '../assets/hand/render.mjs'
import {fittedSvg} from '../assets/hand/fit.mjs'
import {motion,pair} from '../assets/lab/export.mjs'
import {page} from './page.mjs'

function testIndependence(project){
  const a=decode({left:{gesture:'展开手掌'},right:{gesture:'自然舒展',spread:.14}})
  const b=decode(JSON.parse(encode(a)))
  b.poses.L.thumbFan=.75
  const x=JSON.parse(motion(a.poses)).frames[0].pose
  const y=JSON.parse(motion(b.poses)).frames[0].pose
  assert.deepEqual(Object.keys(x).filter(k=>x[k]!==y[k]),['thumbFanL'],'拇指外展不能牵动四指或另一侧')
  assert.notEqual(project(a.poses.L).arm,project(b.poses.L).arm,'拇指外展没有作用于轮廓')
  b.poses.L.spread=.76
  const z=JSON.parse(motion(b.poses)).frames[0].pose
  assert.deepEqual(Object.keys(y).filter(k=>y[k]!==z[k]),['spreadL'],'四指张开不能牵动拇指或另一侧')
}

function testPoses(config,project,model){
  const frame=JSON.parse(motion(config.poses)).frames[0].pose
  for(const [side,role] of Object.entries(roles)){
    const local=config.poses[side]
    assert.deepEqual(handPose(frame,side),local,role+' 写入 V22 动作后参数发生变化')
    const contour=project(local)
    const long=paths(contour,248),short=paths(contour,146)
    assert(long.skin.startsWith('M-248 ')&&short.skin.startsWith('M-146 '),'前臂长度未随透视更新')
    for(const name of ['tips','lines','creases'])assert.equal(long[name],short[name],role+' 透视缩短影响了手指')
    assert(long.skin.includes('Z')&&!/NaN|Infinity/.test(Object.values(long).join('')),role+' 的轮廓无效')
    if(config.layout)checkLayout(side,config.layout[role],local,config.layout.viewBox,model)
  }
}
function verifyFiles(dir,config,project,sheets){
  const same=(file,expected)=>{
    if(readFileSync(join(dir,file),'utf8')!==expected)throw Error(file+' 与本次复建不一致，保留原文件并在新目录复查')
  }
  same('独立双手.svg',pair(config.poses,project))
  same('独立双手.motion.json',motion(config.poses))
  same('双手模型台.html',page(config))
  if(config.layout)same('肘腕定位.svg',fittedSvg(config,project))
  if(existsSync(join(dir,'基准图册'))){
    for(const [name,svg] of Object.entries(sheets))same('基准图册/'+name,svg)
  }
}
function check(){
  const {values:{dir,full,blender,help}}=parseArgs({options:{
    dir:{type:'string'},full:{type:'boolean'},blender:{type:'string'},help:{type:'boolean'}
  }})
  if(help)return console.log('node scripts/check.mjs [--dir 生成目录] [--full] [--blender 可执行文件]')
  if(dir===''||blender==='')throw Error('目录或 Blender 路径不能为空')
  const config=decode(dir?JSON.parse(readFileSync(join(dir,'双手参数.json'),'utf8')):{})
  const model=resizeHand(template,config.shape)
  const project=projector(model)
  verifyTemplates()
  const sheets=referenceAtlas()
  checkDirections()
  testIndependence(project)
  testPoses(config,project,model)
  if(dir)verifyFiles(dir,config,project,sheets)
  console.log('通过基准图册、掌向、镜像、肘腕、独立外展和动作回读检查',dir||'默认姿势')
  if(full)console.log(scan(model))
  if(blender)collisions(blender,config.poses,model)
  else console.log('未执行三维面片自交检测。如需检测，请传入 --blender。')
}
try{check()}catch(error){console.error('检查失败',error.message.slice(0,1600));process.exitCode=1}
