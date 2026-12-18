import {wardrobe,torsoArt} from '../assets/基准/制作/绑定/outfit-art.mjs'

// 取制作母版的静息裁片，避免把某一帧的遮挡烘入胸章、吊坠和织带。
export function frontLayers(){
  const {body,collar,badge,belt}=torsoArt(wardrobe())
  const paths=[]
  function draw([tag,attrs,...children]){
    const attributes=Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')
    if(tag==='path')paths.push(attrs.id+' '+attrs.d)
    return '<'+tag+' '+attributes+'>'+children.map(draw).join('')+'</'+tag+'>'
  }
  const groups=[body,collar,badge,belt].map(draw).join('')
  const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" '+
    'viewBox="330 342 270 362" stroke-linecap="round" stroke-linejoin="round">'+
    '<defs><clipPath id="body_inside"><use href="#body_outline"/></clipPath></defs>'+groups+'</svg>'
  return {svg,paths:paths.sort().join('\n')}
}
