import {scene} from './poses.mjs'
import {vectorize} from './v28/肢体/vector.mjs'
import {surfaceInk} from './v28/衣装/contour.mjs'
import {layers} from './layers.mjs'

const skin='#fff0e4'
const tones={2:[skin,'#874f48',1.65],3:['#fffefd','#765456',1.67],4:['#fffef9','#8d685e',1.37],
  5:['#fbe1ae','#c39360',1.14],6:['#ffda93','#a56d4a',1.42],12:['#d5bebb'],15:['#fcf1da']}

function path(id,d,[fill,stroke='none',width=0]){
  if(!d)return ''
  return '<path id="'+id+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'" d="'+d+'"/>'
}

export function project(draw,{parts,joined=false}){
  const body=parts.some(m=>m.tint)
  return draw(parts,body?{surfaceInk,contrast:24,radius:2.2}:{joined,contrast:10,radius:1.8})
}

export function compose({edge,colors,palm,crease,wash,material},box){
  const groups=material??{joint:wash}
  const fill=colors.map((d,i)=>path('surface-'+i,d,material?tones[i]:['#fff6ee','#dba38e',.59])).join('')
  const tint=Object.entries(groups).map(([k,paths])=>{
    if(!paths.some(Boolean))return ''
    const ref={joint:'base',skin:'surface-2',cloth:'surface-3'}[k]
    return '<defs><clipPath id="clip-'+k+'"><use href="#'+ref+'" clip-rule="evenodd"/></clipPath></defs>'+
      '<g clip-path="url(#clip-'+k+')">'+layers(paths,'wash-'+k,k)+'</g>'
  }).join('')
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+box.map(n=>+n.toFixed(3)).join(' ')+'">'+
    '<g stroke-linecap="round" stroke-linejoin="round" fill-rule="evenodd">'+
    path('base',edge,[material?'#fffefd':skin])+fill+
    tint+
    path('creases',palm,['#d19580'])+path('overlap',crease,['none','#a15f52',1.02])+
    path('outline',edge,material?['none','#68454a',1.92]:['none','#874f48',1.15])+'</g></svg>'
}

export function renderer(scale=2){
  const draw=vectorize(scale)
  return (type,yaw,pose)=>{
    const sample=scene(type,yaw,pose)
    return compose(project(draw,sample),sample.box)
  }
}
