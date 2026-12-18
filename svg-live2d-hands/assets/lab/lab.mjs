import {resizeHand} from '../hand/proportions.mjs'
import template from 'studio/hand-shape.mjs'
import {gestures,turns,handPose,namedGesture,handLabels,digitControls} from '../hand/controls.mjs'
import {clamp} from '../hand/skeleton.mjs'
import {projector} from '../hand/render.mjs'
import {boards} from './views.mjs'
import {direction} from '../hand/frame.mjs'
import {encode,decode,limits} from '../hand/pose.mjs'
import {fittedSvg,mountFitted} from '../hand/fit.mjs'
import {save,pair,motion,sampleSheet,sheetSvg} from './export.mjs'

const $=id=>document.getElementById(id)
const pressed=(b,value)=>b.setAttribute('aria-pressed',value)
const sides=['L','R']
const rest=()=>handPose({},'R')
const instruction=$('notice').textContent
const config=decode(JSON.parse($('input').textContent))
const state={...structuredClone(config),side:'both',bones:false}
const targets=()=>state.side==='both'?sides:[state.side]
const active=()=>state.poses[state.side==='L'?'L':'R']
let model=resizeHand(template,config.shape)
let project=projector(model)
const preview=boards()
let updatePlacement
function place(config,drawing){
  const detail=$('attachment'),holder=$('placement')
  holder.innerHTML=drawing
  $('placed').hidden=detail.hidden=!config.layout
  updatePlacement=null
  if(!config.layout)return
  const svg=holder.firstElementChild
  updatePlacement=mountFitted(svg,project)
  for(const {elbow,wrist,scale} of [config.layout.right,config.layout.left]){
    for(const [point,color] of [[elbow,'#ecb664'],[wrist,'#278a88']]){
      const [x,y]=point
      svg.insertAdjacentHTML('beforeend','<circle cx="'+x+'" cy="'+y+'" r="'+(scale*5)+'" stroke="white" stroke-width="'+scale+'" fill="'+color+'"/>')
    }
  }
}
$('attachment').ontoggle=()=>refresh()
const controls=new Map()
let spin,dirty=false
let sheet,sampledShape
const shapeKey=()=>{
  const side=$('sample').value,pose=state.poses[side]
  return [side,pose.wrist,...digitControls.map(name=>pose[name])].join(',')
}

function draw(){
  dirty=false
  preview(state,model,project)
  if($('attachment').open)updatePlacement?.(state)
  const pose=active()
  controls.forEach(({input,out},name)=>{
    input.value=pose[name]
    out.value=input.max==='1'?Math.round(100*pose[name])+'%':Math.round(pose[name])+'°'
  })
  for(const b of $('sides').children)pressed(b,b.dataset.side===state.side)
  for(const [i,b] of [...$('presets').children].entries())pressed(b,i===namedGesture(pose))
  for(const [i,b] of [...$('faces').children].entries())pressed(b,pose.turn===turns[i+1])
  pressed($('bones'),state.bones)
  $('copy').hidden=state.side==='both'
  if(sampledShape)$('stale').hidden=sampledShape===shapeKey()
}
function refresh(){
  if(!dirty){dirty=true;requestAnimationFrame(draw)}
}
function stop(){
  if(!spin)return
  cancelAnimationFrame(spin);spin=0
  $('spin').textContent='⟳　翻转一周';pressed($('spin'),false)
}
function set(patch){
  stop()
  for(const s of targets())Object.assign(state.poses[s],patch)
  refresh()
}
function choose(s){
  stop()
  state.side=s
  refresh()
}
function option(group,name,patch){
  const b=document.createElement('button')
  b.textContent=name;b.onclick=()=>set(patch)
  $(group).append(b)
}
function range(name,title,extent){
  const row=document.createElement('label')
  row.className='row'
  const field=document.createElement('input'),out=document.createElement('output')
  const span=document.createElement('span');span.textContent=title
  Object.assign(field,{type:'range',id:name,min:extent?-extent:0,max:extent||1,step:extent?1:.001})
  field.oninput=()=>set({[name]:field.valueAsNumber})
  field.ondblclick=()=>set({[name]:rest()[name]})
  controls.set(name,{input:field,out})
  row.append(span,field,out);$(extent?'angle-inputs':'finger-inputs').append(row)
}
for(const [name,values] of gestures)option('presets',name,values)
;['掌心','手背','上托','下压'].forEach((name,i)=>option('faces',name,{turn:turns[i+1]}))
for(const [id,label] of [['turn','翻掌'],['tilt','俯仰'],['wrist','腕角']])range(id,label,limits[id])
digitControls.forEach((key,i)=>range(key,Object.values(handLabels)[i+2]))
for(const b of $('sides').children)b.onclick=()=>choose(b.dataset.side)
$('reset').onclick=()=>set(rest())
function loadConfig(next){
  const updated=resizeHand(template,next.shape)
  const draw=projector(updated)
  const drawing=next.layout?fittedSvg(next,draw):''
  model=updated
  project=draw
  place(next,drawing)
  stop()
  Object.assign(state,structuredClone(next))
  $('notice').textContent=instruction
  choose('both')
  sample()
}
$('initial').onclick=()=>loadConfig(config)
$('load').onclick=()=>$('file').click()
$('file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  try{
    loadConfig(decode(JSON.parse(await file.text())))
    $('notice').textContent='已载入 '+file.name
  }catch(error){$('notice').textContent='未载入，已保留原手势。'+error.message}
}
$('copy').onclick=()=>{const p=active();choose('both');set(p)}
$('bones').onclick=()=>{state.bones=!state.bones;refresh()}
$('spin').onclick=()=>{
  if(spin){stop();return}
  pressed($('spin'),true)
  $('spin').textContent='Ⅱ　停在此处'
  const start=performance.now(),angles={L:state.poses.L.turn,R:state.poses.R.turn}
  const step=now=>{
    const t=clamp((now-start)/6400)
    for(const s of targets()){
      const a=angles[s]+360*t
      state.poses[s].turn=t===1?angles[s]:a>360?a-360:a
    }
    draw()
    if(t<1)spin=requestAnimationFrame(step)
    else stop()
  }
  spin=requestAnimationFrame(step)
}
// 两手联动以各自按下时的角度为起点。横拖不改俯仰，纵拖不改翻掌。
const degreesPerPixel=1.1
function bindDrag(node){
  let drag
  const side=node.dataset.which
  node.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary)return
    stop()
    if(state.side!=='both')choose(side)
    const start=targets().map(key=>{
      const pose=state.poses[key]
      return {pose,turn:pose.turn,tilt:pose.tilt}
    })
    drag={start,x:e.clientX,y:e.clientY,id:e.pointerId}
    node.setPointerCapture(e.pointerId)
  }
  node.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    const dx=Math.round(direction(side)*(e.clientX-drag.x)*degreesPerPixel)
    const dy=Math.round(drag.y-e.clientY)
    for(const {pose,turn,tilt} of drag.start){
      pose.turn=clamp(turn+dx,-limits.turn,limits.turn)
      pose.tilt=clamp(tilt+dy,-limits.tilt,limits.tilt)
    }
    refresh()
  }
  node.onlostpointercapture=()=>{drag=null}
}
document.querySelectorAll('figure').forEach(bindDrag)

function sample(){
  const side=$('sample').value
  sheet=sampleSheet(project,side,state.poses[side])
  sampledShape=shapeKey()
  $('stale').hidden=true
  $('caption').textContent=sheet.title+'　 •　格子下方依次为翻掌角度、俯仰角度。'
  $('strip').replaceChildren()
  for(const {pose,svg,label} of sheet.tiles){
    const b=document.createElement('button')
    b.innerHTML=svg+label
    b.onclick=()=>{
      if(state.side!=='both')choose(side)
      set(pose)
      $('board').scrollIntoView({block:'center'})
    }
    $('strip').append(b)
  }
}
$('save-sheet').onclick=()=>{
  stop()
  if(sampledShape!==shapeKey())sample()
  save('手势_24角度_'+sheet.side+'.svg',sheetSvg(sheet))
}
$('sample').onchange=sample
$('generate').onclick=sample
$('parameters').onclick=()=>save('双手参数.json',encode(state),'application/json')
place(state,state.layout?fittedSvg(state,project):'')
$('placed').onclick=()=>save('肘腕定位.svg',fittedSvg(state,project))
$('vector').onclick=()=>save('独立双手.svg',pair(state.poses,project))
$('motion').onclick=()=>save('独立双手.motion.json',motion(state.poses),'application/json')
document.querySelector('a[href="#angles"]').onclick=()=>{
  if(state.side!=='both')$('sample').value=state.side
  sample()
}
new ResizeObserver(refresh).observe($('board'))
draw()
sample()
