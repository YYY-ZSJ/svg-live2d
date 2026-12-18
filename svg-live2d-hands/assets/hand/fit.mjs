import {direction} from './frame.mjs'
import {armEnd} from './depth.mjs'
import {markup,paint,paths} from './render.mjs'
import {roles} from './pose.mjs'

// 令局部腕心 (0,0) 落在 wrist，(-length,0) 落在 elbow。角色右手仅反射一次横向坐标。
export function attachment(side,{elbow,wrist,scale}){
  if(!Object.hasOwn(roles,side))throw Error('需要绑定侧 L 或 R')
  const [x,y]=wrist,dx=x-elbow[0],dy=y-elbow[1]
  const length=Math.hypot(dx,dy)/scale
  if(!(length>=-armEnd&&Number.isFinite(length)))throw Error(roles[side]+' 前臂在局部坐标中过短，核对肘腕坐标、缩放和透视')
  const a=dx/length,b=dy/length,k=direction(side)
  return {length,matrix:[a,b,-k*b,k*a,x,y]}
}

export function fittedSvg({poses,layout},project){
  const groups=Object.entries(roles).map(([side,role])=>{
    const {length,matrix}=attachment(side,layout[role])
    const pose=poses[side]
    const svg=markup(project(pose),length,side)
    return '<g id="hand_model_'+side+'" data-character="'+role+'" transform="matrix('+matrix.join(' ')+')">'+svg+'</g>'
  })
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+layout.viewBox.join(' ')+'">'+groups.join('')+'</svg>'
}

// 适配已插入角色的两组 SVG，传来的锚点应在各自父组的坐标系内。
export function mountFitted(svg,project){
  const hands=Object.entries(roles).map(([side,role])=>{
    const group=svg.querySelector('#hand_model_'+side)
    const layers=Object.keys(paint).map(k=>[k,group?.querySelector('#model_'+k+'_'+side)])
    if(!group||layers.some(([,node])=>!node))throw Error('缺少完整的手部路径组 '+role)
    let lastPose,lastLength,contour
    return ({poses,layout})=>{
      const {length,matrix}=attachment(side,layout[role])
      group.setAttribute('transform','matrix('+matrix.join(' ')+')')
      const pose=poses[side],key=JSON.stringify(pose)
      if(lastPose===key&&lastLength===length)return
      if(lastPose!==key)contour=project(pose)
      const d=paths(contour,length)
      for(const [k,node] of layers)if(lastPose!==key||k==='skin')node.setAttribute('d',d[k])
      lastPose=key
      lastLength=length
    }
  })
  return frame=>hands.forEach(draw=>draw(frame))
}
