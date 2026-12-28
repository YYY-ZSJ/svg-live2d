import {stationTable} from '../assets/基准/制作/衣装/measure.mjs'
import {landmarks,heightAt,validateHeights} from '../assets/基准/制作/衣装/height.mjs'

function tuple(row,n,name){
  if(!Array.isArray(row)||row.length!==n||!row.every(Number.isFinite))throw Error(name+' 需要 '+n+' 个有限数字')
}
// 共用图纸上同一比例，y 向下。侧面的后缘、前缘为有方向的 Z 值。
export function survey(spec){
  const {marks,slices,centers,...extra}=spec
  if(Object.keys(extra).length)throw Error('未知量体字段 '+Object.keys(extra))
  tuple(marks,5,'marks')
  const [top,,,,bottom]=marks
  if(bottom<=top)throw Error('髋下需要位于颈顶下方')
  const scale=(landmarks.at(-1)-landmarks[0])/(bottom-top)
  const heights=validateHeights(marks.map((y,i)=>i===4?landmarks.at(-1):landmarks[0]+(y-top)*scale))
  if(!Array.isArray(slices)||slices.length<5)throw Error('请提供至少五个截面，覆盖颈顶到髋下')
  for(const [i,row] of slices.entries()){
    tuple(row,4,'slices['+i+']')
    const [y,width,back,front]=row
    if(i&&y<=slices[i-1][0])throw Error('截面应按高度递增')
    if(!(width>0&&front>back))throw Error('宽度应为正，侧面前缘要大于后缘')
  }
  if(slices[0][0]!==top||slices.at(-1)[0]!==bottom)throw Error('截面首尾高度应与 marks 一致')
  function level([station]){
    const rawY=top+(heightAt(station,heights)-landmarks[0])/scale
    const y=Math.min(bottom,Math.max(top,rawY))
    const i=slices.findIndex(([v],j)=>j>0&&v>=y)
    const a=slices[i-1],b=slices[i],t=(y-a[0])/(b[0]-a[0])
    const [,width,back,front]=a.map((v,k)=>(v+t*(b[k]-v))*scale)
    return [station,width/2,(front-back)/2,(front+back)/2]
  }
  const output={levels:stationTable.map(level),heights}
  if(centers!==undefined){
    tuple(centers,2,'centers')
    output.shoulderHalf=centers[0]*scale/2
    output.hipHalf=centers[1]*scale/2
  }
  return output
}
