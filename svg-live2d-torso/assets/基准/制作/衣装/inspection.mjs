import {assembly} from './scene.mjs'
import {orient,extent,plot,svgFile} from './vector.mjs'
import {preview} from './preview.mjs'
import {move,camera} from '../肢体/axes.mjs'
import {add} from '../手模/skeleton.mjs'

function exploded(m,amount){
  if(!amount)return m
  const side=m.group.endsWith('L')?-1:1
  const distance={badge:[0,-20,130],drop:[0,26,150],collar:[0,-55,0],belt:[0,30,0],
    panel:[0,10,90],skirt:[0,35,10],frill:[0,28,0],mantle:[0,0,-115],train:[0,75,-32],
    shawl:[0,0,-105],pin:[203*side,0,47],armband:[136*side,0,0],sleeve:[149*side,24,0]}
  const vector=distance[m.group.replace(/[LR]$/,'')]
  if(!vector)return m
  const shifted=move(m,p=>add(p,vector,amount))
  if(m.group==='train'||m.group==='frill')delete shifted.sourceIds
  return shifted
}
function skeleton(lines,box){
  const size=box[2]*.011
  return '<g fill="#95ebd8" stroke="#214153" stroke-width="'+size*.55+'">'+lines.map(r=>{
    const pts=r.map(([x,y])=>[x,y])
    return '<polyline fill="none" points="'+pts.join(' ')+'"/>'+
      pts.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="'+size+'"/>').join('')
  }).join('')+'</g>'
}
const basis=[[1,0,0],[0,1,0],[0,0,1]]
// 绕转一周时按同一圆柱取景，避免正面和侧面大小忽快忽慢。
function viewBounds(parts){
  let top=Infinity,base=-Infinity,left=Infinity,right=-Infinity,back=Infinity,front=-Infinity
  for(const m of parts)for(const [x,y,z] of m.vertices){
    top=Math.min(top,y);base=Math.max(base,y);left=Math.min(left,x);right=Math.max(right,x)
    back=Math.min(back,z);front=Math.max(front,z)
  }
  const center=[(left+right)/2,(top+base)/2,(front+back)/2]
  let radius=0
  for(const m of parts)for(const [x,,z] of m.vertices)radius=Math.max(radius,Math.hypot(x-center[0],z-center[2]))
  return {center,width:2*radius,height:base-top}
}
function viewBox(bounds,rot,aspect,{pitch,zoom,pan}){
  const {width,height,center}=bounds
  const [cx,cy]=rot(center),a=Math.abs(pitch)*Math.PI/180
  const span=height*Math.cos(a)+width*Math.sin(a)
  const w=1.082*Math.max(width,span*aspect)*100/zoom,h=w/aspect
  return [cx-w*(.5+pan[0]),cy-h*(.5+pan[1]),w,h]
}
export function inspection(el){
  const {canvas,art,axis,stage,caption}=el
  let gpu=null
  try{gpu=preview(canvas)}catch(e){console.warn(e.message)}
  if(!gpu){
    stage.parentElement.classList.add('single')
    el.hint.textContent='WebGL 2 不可用，保留 SVG 转面与导出。'
  }
  const render=plot(2.35)
  let current,world,bounds,rot,box,timer
  function load({pose,mode,apart,size}){
    world=assembly(pose,mode,size)
    if(mode==='form'){
      const {shoulderAt,hipAt}=world.rig
      world.bones.push(['L','R'].map(shoulderAt),['L','R'].map(hipAt))
    }
    world.parts=world.parts.map(m=>exploded(m,apart))
    current=orient(world,0,0,mode)
    bounds=viewBounds(current.parts)
    gpu?.install(current.parts)
    el.count.textContent=world.parts.length+' 件 · '+world.parts.reduce((s,m)=>s+m.vertices.length,0).toLocaleString('zh-CN')+' 点'
  }
  const projected=()=>current.parts.map(m=>move(m,rot))
  function finish(){
    clearTimeout(timer)
    art.setAttribute('viewBox',box.join(' '))
    art.innerHTML=render(projected())
    stage.classList.add('ready')
    caption.textContent='SVG · 可编辑'
  }
  function draw(state,moving=false){
    const {yaw,pitch,bones}=state
    const aspect=stage.clientWidth/(gpu?2:1)/Math.max(stage.clientHeight,1)
    rot=camera(yaw,pitch)
    box=viewBox(bounds,rot,aspect,state)
    gpu?.draw(basis.flatMap(rot),box)
    axis.innerHTML=bones?skeleton(current.bones.map(row=>row.map(rot)),box):''
    axis.setAttribute('viewBox',box.join(' '))
    clearTimeout(timer)
    stage.classList.remove('ready')
    caption.textContent='平涂 · 实时'
    if(!gpu)finish()
    else if(!moving)timer=setTimeout(finish,125)
  }
  function vector(){
    const pieces=projected()
    return svgFile(render(pieces),extent(pieces,box[2]/box[3]))
  }
  return {load,draw,finish,vector,parts:()=>world.parts,hasGPU:!!gpu}
}
