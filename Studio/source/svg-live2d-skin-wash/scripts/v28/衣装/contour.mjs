import {blankWash,contours,washSVG} from '../手模/wash.mjs'
import {ease} from '../肢体/axes.mjs'

export const blush={fill:'#ec796f','fill-opacity':'.037','fill-rule':'evenodd'}
export const silk={fill:'#8c7aa6','fill-opacity':'.026','fill-rule':'evenodd'}
const bell=(x,w)=>Math.exp(-(x*x)/(w*w))
const spot=(x,y,u,v)=>bell(x,u)*bell(y,v)

// 在未变形的版型上定位明暗转折。底衫只取张力弧，皮肤才保留锁骨与躯干标志。
export function volume(x,y,z,cloth=false){
  const a=Math.abs(x),u=a-42,front=ease((z+1)/35)
  const arch=542-.012*u*u-.09*u
  const under=bell(u,31)*bell(y-arch,cloth?10:6.2)
  const outside=spot(a-74+.12*(y-504),y-520,14,32)
  const sternum=spot(x,y-500,10,26)
  if(cloth){
    const dart=spot(a-55+.25*(y-560),y-566,8,28)
    const sheen=spot(u,y-532,36,14)
    return -front*(5.8*under+4.5*outside+3.3*dart+2.6*sheen+1.9*sternum)
  }
  const neck=spot(a-17+.29*(y-385),y-384,5,33)
  const collar=spot(a-39,y-430+Math.sin((a-16)/39)*8,31,3.8)
  const pit=spot(a-79+.14*(y-462),y-458,7,20)
  const rib=spot(a-56+.19*(y-567),y-573,12,35)
  const navel=spot(x,y-664,4.6,6.6)
  const hip=spot(a-58+.78*(y-741),y-741,9,41)
  const abdomen=spot(x,y-621,6.5,33)+spot(x,y-708,12,22)
  const back=spot(x,y-512,8,92)+.65*spot(x,y-669,12,71)
  const scapula=spot(a-48-.38*(y-478),y-478,8,27)
  const dimples=spot(a-36,y-717,7,10)
  const cleft=spot(x,y-794,7,45)
  const face=4*neck+6*collar+6.3*pit+4.8*sternum+10.8*under+5.4*outside+
    2.7*rib+11.6*navel+4.4*hip+1.8*abdomen+3*spot(u,y-526,38,19)+4*spot(x,y-431,10,8)
  return front*face+ease(-z/32)*(4.1*back+3.7*scapula+4.8*dimples+10*cleft)
}

// 从最终可见的三角面取样，深度写入时一并覆盖被衣片、手臂遮住的部分。
export function surfaceInk(grid,parts){
  const {width,height,ink,scale,x0,y0,tint}=grid
  const layers={skin:blankWash(),cloth:blankWash()}
  const step=Math.max(1,Math.round(scale*.84)),pitch=step/scale
  for(const m of parts){
    if(!m.tint)continue
    let l=width,r=0,t=height,b=0
    for(const [x,y] of m.vertices){
      const i=(x-x0)*scale,j=(y-y0)*scale
      l=Math.min(i,l);r=Math.max(i,r);t=Math.min(j,t);b=Math.max(j,b)
    }
    l=Math.floor(l);t=Math.floor(t)
    const n=3+Math.ceil((r-l)/step),h=3+Math.ceil((b-t)/step)
    const field=new Float32Array(n*h)
    for(let row=1;row<h-1;row++){
      let i=(t+(row-1)*step)*width+l
      for(let col=1;col<n-1;col++,i+=step)if(ink[i]===m.color)field[row*n+col]=Math.abs(tint[i])
    }
    contours(field,n,x0+l/scale-pitch,y0+t/scale-pitch,pitch,layers[m.group==='top'?'cloth':'skin'])
  }
  return layers
}
export function surfaceSVG(material){
  return material?washSVG(material.skin,blush)+washSVG(material.cloth,silk):''
}
