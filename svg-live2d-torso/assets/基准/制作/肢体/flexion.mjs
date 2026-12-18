import {rad,clamp,add} from '../手模/skeleton.mjs'
import {dot,interpolate,rotate,unitTo,down,ease} from './axes.mjs'

// 以屈曲的角平分面为基准。在肘窝和腘窝，挤到一起的两侧软组织沿骨干滑动。
// 外侧贴着骨点绕弧，接近伸直时自然过渡回原截面。
export function flexion(start,fore,joint,turn,scale=1){
  const center=interpolate(start,fore,.5)
  const half=turn*rad*.5,s=Math.sin(half),c=Math.cos(half)
  const inward=turn<.001?rotate(center,[0,0,1]):unitTo(rotate(start,down),rotate(fore,down))
  const nx=dot(inward,rotate(center,[1,0,0])),nz=dot(inward,rotate(center,[0,0,1]))
  function inside(d,h){
    const gap=127*scale
    const reach=h*s/Math.max(c,.43)
    const pad=reach*clamp(1-d/gap)**1.28
    const y=d*c-h*s+pad*c
    const fold=15*scale*ease(h/(20*scale))*s
    const z=h*c+(d+pad)*s+(Math.hypot(y,fold)-Math.abs(y))*s
    return [Math.max(y,.055*d),z]
  }
  function outside(d,r){
    const span=r*half*.78
    if(span>0&&d<span){
      const a=half*d/span
      return [r*Math.sin(a),-r*Math.cos(a)]
    }
    const along=d-span*clamp(1-(d-span)/(59*scale))**2
    return [along*c+r*s,along*s-r*c]
  }
  return (x,d,z)=>{
    const h=x*nx+z*nz
    const [y,depth]=h>0?inside(Math.abs(d),h):outside(Math.abs(d),-h)
    const k=depth-h
    return add(joint,rotate(center,[x+k*nx,Math.sign(d)*y,z+k*nz]))
  }
}
