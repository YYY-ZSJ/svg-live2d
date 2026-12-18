import {camera,move,sub} from '../肢体/axes.mjs'
import {vectorize} from '../肢体/vector.mjs'
import {swatches,path,ink} from '../肢体/finish.mjs'
export const tones={
  2:ink.skin,3:['#fffefd','#765456',1.67],4:['#fffef9','#8d685e',1.37],
  5:['#fbe1ae','#c39360',1.14],6:['#ffda93','#a56d4a',1.42],7:['#f7bd59','#ab714a',1.22],
  8:['#9ddbd9','#99633c',1.21],9:['#f5fff9'],10:['#fffdfb','#876568',1.49],
  11:['#dfd9eb','#8f7788',1.42],12:['#d5bebb'],14:ink.skin,15:['#fcf1da'],13:['#fff6ee','#dba38e',.59],21:['#fffefd','#79524e',1.44],26:['#f6d394']
}
for(const [i,value] of Object.entries(swatches))tones[+i+20]=value
export const focus={fit:934,form:585,chest:590,suit:632,belt:630,wrap:708,shawl:526,skirt:1020,outfit:866,sleeve:585}
export function orient(model,yaw,pitch,mode){
  const rotate=camera(yaw,pitch)
  const origin=[model.rig.p.hipX,focus[mode]+model.rig.p.hipY,0]
  const place=p=>rotate(sub(p,origin))
  return {parts:model.parts.map(m=>move(m,place)),bones:model.bones.map(b=>b.map(place))}
}
export function extent(parts,aspect=1,pad=1.094){
  let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity
  for(const m of parts)for(const [x,y] of m.vertices){
    a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y)
  }
  const width=Math.max(c-a,(d-b)*aspect)*pad,height=width/aspect
  return [(a+c-width)/2,(b+d-height)/2,width,height]
}
export function plot(scale=1.35){
  const draw=vectorize(scale)
  return parts=>{
    const {edge,colors,crease,palm}=draw(parts,{contrast:24,radius:2.2})
    const fills=colors.map((d,id)=>d?path(d,tones[id],'surface-'+id):'')
    const strokes=path(crease,['none','#986f65',1.12],'overlap')+path(palm,ink.palm,'palm')
    return '<g stroke-linecap="round" stroke-linejoin="round">'+path(edge,['#fffefd'])+
      fills.join('')+strokes+path(edge,['none','#68454a',1.92],'outline')+'</g>'
  }
}
export const svgFile=(body,box)=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+box.join(' ')+'">'+body+'</svg>'
