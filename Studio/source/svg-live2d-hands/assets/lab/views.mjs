import {clay} from 'studio/hand-clay.mjs'
import template from 'studio/hand-shape.mjs'
import {handMesh} from '../hand/surface.mjs'
import {subdivision} from '../hand/subdivide.mjs'
import {direction,frame,windowBox,outline} from '../hand/frame.mjs'

function joints(mesh,k){
  const colors=['#ffcf77','#7aeada','#85c9ff','#dcb9ff','#ffa797']
  const point=p=>p.slice(0,2).map(n=>n.toFixed(2))
  const draw=(bone,i)=>{
    const line=bone.joints.map(v=>point(mesh.project(v)))
    const dots=line.map(([x,y],j)=>'<circle cx="'+x+'" cy="'+y+'" r="'+(j===0?2.6:2.05)+'"/>')
    return '<g fill="'+colors[i]+'"><path d="M0 0L'+line.join(' ')+'" stroke="'+colors[i]+'" stroke-width="1.6" fill="none"/>'+dots.join('')+'</g>'
  }
  return '<g transform="scale('+k+' 1)" stroke="#122c43" stroke-width=".65">'+
    mesh.bones.map(draw).join('')+'<circle r="3.65" fill="white"/></g>'
}

export function boards(){
  const smooth=subdivision(template)
  const slots=['L','R'].map(side=>{
    const top=document.querySelector('#drawings [data-which="'+side+'"]')
    const bottom=document.querySelector('#structure [data-which="'+side+'"]')
    const sheet=top.querySelector('svg'),canvas=bottom.querySelector('canvas')
    const marks=bottom.querySelector('svg'),render=clay(canvas)
    const read=document.getElementById('read'+side)
    const posed=document.getElementById('posed'+side),mini=document.getElementById('mini'+side)
    const k=direction(side)
    if(!render)document.getElementById('label').textContent='同姿势　/　骨骼线框'
    return (pose,bones,active,model,project)=>{
      const f=frame(pose)
      const dpr=Math.max(1,window.devicePixelRatio)
      const w=Math.round(bottom.clientWidth*dpr),h=Math.round(bottom.clientHeight*dpr)
      if(!w||!h)return
      const contour=project(pose)
      const box=windowBox(f,k)
      sheet.setAttribute('viewBox',box)
      mini.setAttribute('viewBox',box)
      posed.innerHTML=outline(contour,side)
      read.value=Math.round(pose.turn)+'°　/　'+Math.round(pose.tilt)+'°'
      top.dataset.selected=active
      const mesh=handMesh(model,pose)
      marks.setAttribute('viewBox',box)
      marks.innerHTML=bones||!render?joints(mesh,k):''
      if(!render)return
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
      const vertices=smooth.positions(mesh.vertices)
      render({vertices,faces:smooth.faces},{side:k,size:Math.max(f.w,f.h*w/h),origin:[f.x,f.y]})
    }
  })
  return ({poses,side,bones},model,project)=>{
    slots[0](poses.L,bones,side!=='R',model,project)
    slots[1](poses.R,bones,side!=='L',model,project)
  }
}
