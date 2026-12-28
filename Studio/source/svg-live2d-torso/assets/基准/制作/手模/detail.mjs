import {attach,visibleInk} from './brush.mjs'

export function handLines(surface){
  const pen=attach(surface),strokes=[]
  const brush=(...args)=>strokes.push(pen(...args))
  // 大鱼际弧，掌横纹。手背只留两处肌腱。
  brush(1,[27,-3],[48,-4],[58,-24],1.1)
  brush(1,[58,22],[61,6],[71,-8],.87)
  brush(-1,[31,-5],[49,-7],[68,-15],.75)
  brush(-1,[42,6],[53,7],[65,11],.65)
  return points=>strokes.map(stroke=>stroke(points))
}
export function detail(surface){
  const lines=handLines(surface)
  return (points,{width,scale,x0,y0,near})=>{
    const visible=([x,y,z])=>{
      const i=Math.round(y*scale+y0)*width+Math.round(x*scale+x0)
      return Math.abs(near[i]-z)<.84
    }
    return {creases:visibleInk(lines(points),visible)}
  }
}
