import {volume} from './contour.mjs'
import {rad,mix} from '../手模/skeleton.mjs'
import {ease} from '../肢体/axes.mjs'
import {section,front} from './form.mjs'
import {strip,sideName} from './surface.mjs'
const tau=2*Math.PI
// 领下挂颈前片与背片在腋下会合。肩上留出空隙和独立翻领的宽度。
function cut(a){
  const front=(1+Math.cos(a))*.5
  const edge=147-29*Math.cos(a)
  const back=ease(-Math.cos(a)/.49)*ease((Math.abs(Math.sin(a))-.38)/.38)
  return mix(395,401,front)+edge*Math.abs(Math.sin(a))**2.42+51*back
}
const torsoPoint=(a,y,z=0)=>section(y,a,5.3+z)
const yAt=(a,t)=>mix(cut(a),641,t)
const collar=(a,t,extra=0)=>{
  const top=371+14*Math.max(0,Math.cos(a))**7
  const bottom=421-3*Math.cos(2*a)
  const side=Math.abs(Math.sin(a))
  // 翻折沿锁骨走向止于肩根，贴住颈部转折。
  const y=mix(top,bottom-22*side**2,t)
  return section(y,a,5.2+3.6*t+extra)
}
export function bodice(){
  const pieces=[
    strip('挂颈上衣','top',3,36,80,(u,t)=>torsoPoint(u*tau,yAt(u*tau,t)),{loop:true}),
    strip('立领','collar',4,12,64,(u,t)=>collar(u*tau,t),{loop:true}),
    strip('领缘金饰','collar',6,4,64,(u,t)=>collar(u*tau,t*.26,1.25),{loop:true}),
    strip('挂颈金缘','top',5,4,104,(u,t)=>torsoPoint(u*tau,cut(u*tau)+t*8.3,1.05),{loop:true})
  ]
  for(const k of [-1,1]){
    const side=sideName(k)
    pieces.push(
      strip(side+'上襟弧线','top',6,2,42,(u,t)=>{
        const a=k*(.19+.835*u)
        return torsoPoint(a,mix(432,cut(a)+2,u)+21*Math.sin(Math.PI*u)+7.6*t,1.45)
      },{reverse:k<0}),
      strip(side+'竖向织带','top',5,32,2,(u,t)=>{
        const y=458+t*175
        const x=k*(12.1+2*Math.sin(t*4)+u*6.4)
        return [x,y,front(x,y,5.3)+1.75]
      },{reverse:k<0}),
      strip(side+'交叠织带','top',15,17,2,(u,t)=>{
        const y=543+t*79
        const x=k*(mix(-14,53,t)+4*u-2-10*Math.sin(Math.PI*t))
        return [x,y,front(x,y,5.3)+(k<0?4.8:3.3)]
      },{reverse:k<0}),
      strip(side+'公主线','top',12,18,1,(u,t)=>{
        const a=k*(.784+.058*Math.cos(Math.PI*2*t)+.021*u)
        return torsoPoint(a,511+t*100,1.05)
      },{reverse:k<0})
    )
  }

  pieces[0].tint=pieces[0].vertices.map(p=>volume(...p,true))
  return pieces
}
