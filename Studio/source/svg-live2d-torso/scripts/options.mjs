import {survey} from './survey.mjs'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {bodyChannels} from '../assets/基准/制作/动作/joints.mjs'
import {measure,stationTable} from '../assets/基准/制作/衣装/measure.mjs'
import {request} from '../assets/基准/制作/衣装/request.mjs'
import {fittings} from '../assets/基准/制作/衣装/poses.mjs'
import {modes} from '../assets/基准/制作/衣装/scene.mjs'

export const skill=fileURLToPath(new URL('../',import.meta.url))
export const digest=data=>createHash('sha256').update(data).digest('hex')
export const json=data=>JSON.stringify(data,null,2)+'\n'
export function read(path){
  return JSON.parse(readFileSync(resolve(path),'utf8').replace(/^\uFEFF/,''))
}
export function options(input){
  const size=measure(input.measure)
  const view=request(input.pose,!!size,input.frame,input.camera)
  return {view,size,allAngles:input.atlas}
}
export function dimensions(size){
  if(!size)return {levels:stationTable}
  return {levels:size.rows.map(r=>r.slice(0,4)),shoulderHalf:size.shoulderHalf,hipHalf:size.hipHalf,heights:size.heights}
}
export function fromCLI(args){
  const input={pose:args.pose?read(args.pose):{},frame:args.frame===undefined?1:Number(args.frame),
    atlas:!!args.atlas,blender:!!args.blender}
  input.camera={}
  if(args.mode!==undefined)input.camera.mode=args.mode
  for(const k of ['yaw','pitch'])if(args[k]!==undefined)input.camera[k]=Number(args[k])
  if([args.body,args.measure,args.survey].filter(Boolean).length>1)throw Error('--body、--measure、--survey 只选一种输入')
  if(args.survey){
    input.survey=read(args.survey)
    input.measure=survey(input.survey)
  }else if(args.measure)input.measure=read(args.measure)
  else if(args.body)input.measure={levels:stationTable}
  return input
}
export function channels(size){
  const table=Object.fromEntries(Object.entries(bodyChannels).map(([key,[title,...range]])=>{
    const info=key.endsWith('L')?'角色右（画面左）':key.endsWith('R')?'角色左（画面右）':''
    return [key,[info?info+title.slice(1):title,...range]]
  }))
  return {观察部件:size?{form:modes.form}:modes,动作:Object.fromEntries(fittings.map(f=>[f.id,f.label])),
    栏位:['含义','下限','上限','默认值','单位（可选）'],通道:table}
}
