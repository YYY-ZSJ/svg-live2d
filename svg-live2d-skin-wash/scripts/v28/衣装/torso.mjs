import {section} from './form.mjs'
import {ease} from '../肢体/axes.mjs'
import {lathe,series} from './surface.mjs'
import {volume} from './contour.mjs'

const peak=(a,b)=>Math.exp(-a*a-b*b)
function model(x,y,z){
  const a=Math.abs(x),v=a-41
  const under=542-.012*v*v-.09*v
  const front=ease((z+2)/30)
  const base=5.4*peak(v/30,(y-510)/29)-11*peak(x/18,(y-513)/34)
  const fold=5.9*peak(v/33,(y-under)/9)
  const sternum=2.2*peak(x/14,(y-437)/22)
  const line=2.6*peak(x/5,(y-664)/6.4)+1.25*peak(x/9,(y-623)/43)
  const hip=2.2*peak((a-58+.78*(y-741))/12,(y-741)/38)
  const blade=3.3*peak((a-48-.28*(y-478))/22,(y-474)/34)
  const spine=3.2*peak(x/11,(y-548)/126)
  const seat=9*peak(x/10,(y-799)/44)
  z+=front*(base-fold-sternum-line-hip)+ease(-z/34)*(spine-blade+seat)
  return [x,y,z]
}

// 截面的肩宽与髋高沿用服装台，过滤原始测量点间的小折面。
export function torsoPoint(y,u){
  const p=section(y,u)
  const h=Math.min(3.5,y-318,864-y)
  const prev=section(y-h,u),next=section(y+h,u)
  const left=section(y,u-.045),right=section(y,u+.045)
  const axis=i=>.30*p[i]+.20*(prev[i]+next[i])+.15*(left[i]+right[i])
  return model(axis(0),y,axis(2))
}
export function torso(){
  const levels=series(149,i=>318+i*3)
  const body=lathe('上身','body',2,levels,(u,y)=>torsoPoint(y,u),168,true)
  body.tint=body.vertices.map(p=>volume(...p))
  return body
}
