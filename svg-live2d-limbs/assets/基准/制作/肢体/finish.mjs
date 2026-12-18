// 颜色与线宽沿用白金服装母版。脚与靴子可以分别输出独立图层。
import {materials as M} from './boot.mjs'
const leather='#fffefd'
export const swatches={
  [M.edge]:['#f9e4c0','#cca06b',.94],[M.vamp]:['#fff6de','#dbaf73',1.18],
  [M.cap]:['#fce1ab','#c79759',1.3],[M.sole]:['#e3b37b','#85573d',1.4],
  [M.crest]:['#fce1ab','#a67042',1.54],[M.star]:['#fff1c6','#dfb46b',1.07],
  [M.stone]:['#9ddbd9','#ab8856',.95],[M.glint]:['#f5fff9'],
  [M.heel]:['#f7dbac','#81543d',1.48],[M.pad]:['#bf844d','#85573d',1.08]
}
export const ink={
  skin:['#fff0e4','#874f48',1.65],bone:['none','#b66c59',1.06],
  palm:['#bd7867'],paper:[leather],outline:['none','#72483e',1.94],crease:['none','#a4725a',1.22]
}
export function path(d,[fill,stroke='none',width=0],id=''){
  return d?'<path '+(id?'id="'+id+'" ':'')+'d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'" fill-rule="evenodd"/>':''
}
export function bootSVG({edge,colors,crease}){
  return path(edge,ink.paper)+colors.map((d,i)=>path(d,swatches[i])).join('')+path(crease,ink.crease)+path(edge,ink.outline)
}
export function skinSVG({edge,crease,palm,colors}){
  return path(edge,ink.skin)+path(colors?.[2],['#fff6ee','#dba38e',.59])+path(crease,ink.bone)+path(palm,ink.palm)
}
