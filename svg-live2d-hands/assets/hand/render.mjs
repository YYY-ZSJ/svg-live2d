import {detail} from './detail.mjs'
import {handMesh} from './surface.mjs'
import {depthSurface} from './depth.mjs'
import {contours} from './outline.mjs'
import {subdivision} from './subdivide.mjs'

export function projector(template,scale=2){
  const grid=depthSurface(scale),surface=subdivision(template),brush=detail(surface)
  return pose=>{
    const mesh=handMesh(template,pose)
    const vertices=surface.positions(mesh.vertices)
    const profile=contours(grid,grid.paint(vertices,surface))
    return {...profile,creases:brush(vertices,grid,pose)}
  }
}

export function paths({arm,holes,lines,tips,creases},length=248){
  return {
    skin:'M-'+length+' -33Q-'+(length*.5+56)+' -30.2 '+arm.slice(1)+'Q-'+(length*.5+56)+' 25.3 -'+length+' 34Z'+holes,
    lines,tips,creases
  }
}

// 可直接编辑的四层 SVG。主轮廓、指甲、结构笔触和指缝共用同一投影。
export const paint={
  skin:{fill:'#fff0e4',stroke:'#965348','stroke-width':'1.33','fill-rule':'evenodd'},
  tips:{fill:'#fff6ee',stroke:'#dba38e','stroke-width':'.59'},
  creases:{fill:'#d19580'},
  lines:{fill:'none',stroke:'#ad6455','stroke-width':'1.02'}
}
export function markup(contour,length,side){
  const d=paths(contour,length)
  return '<g stroke-linecap="round" stroke-linejoin="round">'+Object.entries(paint).map(([id,attrs])=>{
    const style=Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')
    const name=side?'id="model_'+id+'_'+side+'" ':''
    return '<path '+name+style+' d="'+d[id]+'"/>'
  }).join('')+'</g>'
}
