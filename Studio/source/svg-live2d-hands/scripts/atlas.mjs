import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gestures} from '../assets/hand/controls.mjs'
import {character} from '../assets/hand/frame.mjs'
import {projector} from '../assets/hand/render.mjs'
import {sampleSheet,sheetSvg} from '../assets/lab/export.mjs'

const read=file=>readFileSync(new URL(file,import.meta.url),'utf8')
const data=read('../assets/hand/shape.json')
const baseline=JSON.parse(read('baseline.json'))
export const template=JSON.parse(data)
const digest=value=>createHash('sha256').update(value).digest('hex')

export function verifyTemplates(){
  for(const [file,expected] of [['../assets/独立双手.blend',baseline.rig],['../references/手势基准.png',baseline.study]]){
    if(digest(readFileSync(new URL(file,import.meta.url)))!==expected)throw Error('参考资产与 V22 不一致 '+file)
  }
}

// 基准来自经确认的 V22 文件。自定义手势单独导出，不覆盖基准。
export function referenceAtlas(){
  if(digest(data)!==baseline.shape)throw Error('手部网格与 V22 基准不一致')
  const project=projector(template,3)
  const sheets={}
  for(const [name,values] of gestures)for(const side of ['L','R']){
    const file=character(side)+'_'+name+'.svg'
    const sheet=sampleSheet(project,side,{wrist:0,...values})
    const svg=sheetSvg(sheet,true)
    if(sheet.tiles.length!==24||digest(svg)!==baseline.sheets[file])throw Error(file+' 与 V22 基准不同，请核查手型、投影精度和取景')
    sheets[file]=svg
  }
  if(Object.keys(sheets).length!==Object.keys(baseline.sheets).length)throw Error('手势图册不完整')
  return sheets
}
