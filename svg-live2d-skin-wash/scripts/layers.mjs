import {glaze} from './v28/手模/wash.mjs'
import {blush,silk} from './v28/衣装/contour.mjs'

export const paints={joint:glaze,skin:blush,cloth:silk}

export function validPaint({material='joint',color,gain=1}){
  if(!Object.hasOwn(paints,material))throw Error('非法材质')
  if(color!==undefined&&(typeof color!=='string'||!/^#[\da-f]{6}$/i.test(color)))throw Error('色值须为 #RRGGBB')
  if(!Number.isFinite(gain)||gain<0||gain>2)throw Error('gain 须在 0 到 2 之间')
}

// 让增益作用于各阶光学厚度，保留低覆盖处的比例。组 opacity 会改变叠加结果。
export function alphaAt(alpha,gain){
  return +(1-Math.pow(1-Number(alpha),gain)).toFixed(7)
}

export function layers(paths,id,material,fill=paints[material].fill,gain=1){
  const style=paints[material]
  const alpha=alphaAt(style['fill-opacity'],gain)
  const attrs=' stroke="none" data-wash="'+material+'" fill="'+fill+'" fill-opacity="'+alpha+'" fill-rule="'+style['fill-rule']+'"'
  const slots=paths.map((d,i)=>'<path id="'+id+'-'+(i+1)+'" d="'+(d||'M0 0')+'"/>')
  return '<g id="'+id+'"'+attrs+'>'+slots.join('')+'</g>'
}
