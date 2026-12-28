import raw from './sections.json' with {type:'json'}
import {mix,clamp} from '../手模/skeleton.mjs'
import {lathe,tau} from './surface.mjs'

const count=(raw[0].length-4)/2
const heights=raw.map(r=>r[0])
const last=raw.length-1
function sample(row,u,extra){
  const t=((u/tau)%1+1)%1*count
  const i=Math.floor(t),j=(i+1)%count
  const val=k=>mix(row[4+i*2+k],row[4+j*2+k],t-i)
  return [val(0)*(row[1]+extra),row[0],val(1)*(row[2]+extra)+row[3]]
}
export function section(y,u,gap=0){
  let i=1
  while(i<last&&heights[i]<y)i++
  const t=clamp((y-heights[i-1])/(heights[i]-heights[i-1]))
  const a=sample(raw[i-1],u,gap),b=sample(raw[i],u,gap)
  return [mix(a[0],b[0],t),y,mix(a[2],b[2],t)]
}
export function front(x,y,gap=0){
  let a=0,b=Math.PI*.57
  for(let i=0;i<11;i++){
    const m=(a+b)/2
    if(section(y,m,gap)[0]<Math.abs(x))a=m
    else b=m
  }
  return section(y,(a+b)/2,gap)[2]
}
export function mannequin(rows=raw){
  return lathe('颈肩与躯干','body',2,heights,(a,y,i)=>rows===raw?section(y,a):sample(rows[i],a,0),count,true)
}
export function fittingCap(){
  return lathe('颈台端盖','stand',6,[[307,21],[309,26],[314,28],[319,28]],(a,[y,r])=>[Math.sin(a)*r,y,Math.cos(a)*r-1],48,true)
}
