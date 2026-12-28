import {rad} from './skeleton.mjs'
import {markup} from './render.mjs'

// 手模局部的左右按屏幕方向编号。独立预览不再经过角色的前臂层，因此在这里镜像一次。
export const direction=side=>side==='L'?-1:1
export const character=side=>side==='L'?'角色右手':'角色左手'
export function frame(pose){
  const s=Math.sin(pose.wrist*rad)
  // 手指朝向镜头时掌长缩短，取景中心同步退到腕心附近，保留远端的拇指。
  const reach=Math.cos(pose.tilt*rad)
  return {x:53*Math.cos(pose.wrist*rad)*reach,y:-65*s*reach,w:246,h:178+Math.abs(s)*40}
}
export function windowBox(f,k){
  return [k*f.x-f.w/2,f.y-f.h/2,f.w,f.h].join(' ')
}
export function outline(contour,side){
  return '<g transform="scale('+direction(side)+' 1)">'+markup(contour)+'</g>'
}
