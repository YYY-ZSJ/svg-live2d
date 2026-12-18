import {fittings,fittingById} from './poses.mjs'
import {inspection} from './inspection.mjs'
import {modes} from './scene.mjs'
import {fabrics,garmentObj,mtlName} from './export.mjs'
import {poseDraft,mixPosture} from '../动作/score.mjs'
import {request} from './request.mjs'
import {measure} from './measure.mjs'
import {bodyChannels,limit} from '../动作/joints.mjs'

const get=id=>document.getElementById(id)
const stage=get('stage')
const viewer=inspection(Object.fromEntries(['stage','canvas','art','axis','count','caption','hint'].map(k=>[k,get(k)])))
const camera={yaw:0,pitch:0,zoom:100,pan:[0,0]}
const initial=JSON.parse(get('start').textContent)
const size=measure(initial.measure)
const state={...camera,...initial.view,pose:{...initial.view.pose},size,bones:false,apart:0,orbit:false}
if(size){
  get('wear').hidden=true
  get('modes').hidden=true
  get('edition').textContent='独立量体　/　33 个截面'
  get('msg').textContent='独立躯干。姿势可载入动作台，尺寸另存于量体文件。'
}
const draft=()=>poseDraft(state.pose,'outfit')
const wrap=a=>((a%360+540)%360)-180
const ranges=[]
function buttons(id,items,apply){
  const group=get(id)
  for(const [key,title] of items){
    const b=document.createElement('button')
    b.textContent=title
    b.dataset.key=key
    b.onclick=()=>apply(key)
    group.append(b)
  }
  return key=>{for(const b of group.children)b.setAttribute('aria-pressed',b.dataset.key===String(key))}
}

function range(parent,key,title,raw){
  const [,min,max,,suffix='']=raw??bodyChannels[key]
  const slider=document.createElement('input'),output=document.createElement('output')
  Object.assign(slider,{type:'range',min,max,id:key,step:max-min<=2?.01:1})
  const label=document.createElement('label')
  label.append(title,slider,output)
  get(parent).append(label)
  const pose=!raw
  const assign=value=>{
    if(pose){state.pose[key]=value;state.id=''}
    else state[key]=value
    stop()
    update(parent!=='camera')
  }
  slider.oninput=()=>assign(+slider.value)
  slider.ondblclick=()=>assign((raw??bodyChannels[key])[3])
  ranges.push(()=>{
    const value=pose?state.pose[key]:state[key]
    slider.value=value
    output.value=(max-min<=2?Math.round(value*100):Math.round(value))+(max-min<=2?'%':suffix)
  })
}
const modeButton=buttons('modes',Object.entries(size?{}:{form:'躯干',chest:'上身',fit:'全身试穿',suit:'连身衣',shawl:'披肩',wrap:'双袖',sleeve:'单袖',belt:'腰带',skirt:'裙摆',outfit:'整套衣装'}),key=>{
  state.mode=key
  state.zoom=100;state.pan=[0,0];state.apart=0
  update(true)
})
const poseButton=buttons('poses',fittings.map(f=>[f.id,f.label]),setPose)
const angleButton=buttons('angles',[[0,'正面'],[45,'斜侧'],[90,'右侧'],[180,'背面'],[-90,'左侧']],yaw=>{
  stop()
  Object.assign(state,camera,{yaw})
  update()
})
for(const [key,label] of Object.entries({twist:'胸廓转向',pelvis:'骨盆转向',waist:'腰部侧弯',bow:'鞠躬',shrugR:'左肩抬落',shrugL:'右肩抬落',hipRoll:'胯部倾斜',hipX:'重心横移',hipY:'重心升降'}))range('stance',key,label)
range('cloth','sway','左右送摆')
range('cloth','trainLift','披帛扬起')
range('cloth','apart','分件间距',['',0,1,0])
for(const [side,title] of [['R','左'],['L','右']]){
  for(const [k,name] of [['arm','臂开合'],['armDepth','上臂前后'],['elbow','肘弯曲'],['depth','臂前探'],['wrist','腕角']])range('arms',k+side,title+name)
}
range('camera','yaw','转面',['',-180,180,0,'°'])
range('camera','pitch','俯仰',['',-90,90,0,'°'])
range('camera','zoom','缩放',['',60,370,100,'%'])
let redraw=0,changed=false,drag=null,tick=0
let playStart=null
const transitionMs=1850
function advance(now){
  const position=(now-playStart)/transitionMs
  const i=Math.floor(position)%fittings.length
  state.pose=mixPosture(fittings[i].pose,fittings[(i+1)%fittings.length].pose,position%1)
  state.id=fittings[i].id
  changed=true
}
function setPose(key){
  stop()
  state.pose={...fittingById[key].pose}
  state.id=key;state.pan=[0,0]
  update(true)
}
function update(rebuild=false){
  changed||=rebuild
  if(redraw)return
  redraw=requestAnimationFrame(time=>{
    redraw=0
    if(playStart!==null)advance(Math.max(time,playStart))
    if(state.orbit&&tick)state.yaw=wrap(state.yaw+Math.min(100,time-tick)*.029)
    tick=state.orbit?time:0
    if(changed){
      viewer.load(state)
      poseButton(state.id);modeButton(state.mode)
      changed=false
    }
    angleButton(state.pitch?'':state.yaw===-180?180:state.yaw)
    for(const sync of ranges)sync()
    viewer.draw(state,state.orbit||!!drag||playStart!==null)
    if(state.orbit||playStart!==null)update()
  })
}
function stop(){
  state.orbit=false
  if(playStart!==null){state.id='';changed=true}
  playStart=null
  get('play').textContent='连续试摆'
  get('play').setAttribute('aria-pressed',false)
  get('orbit').setAttribute('aria-pressed',false)
  get('orbit').textContent='自动旋转'
}
function reset(){
  stop();Object.assign(state,camera);update()
}
get('orbit').onclick=()=>{
  if(state.orbit)stop()
  else{
    state.orbit=true
    get('orbit').setAttribute('aria-pressed',true)
    get('orbit').textContent='停止旋转'
  }
  update()
}
get('play').onclick=()=>{
  const startPlayback=playStart===null
  stop()
  if(startPlayback){
    playStart=performance.now()
    get('play').textContent='暂停试摆'
    get('play').setAttribute('aria-pressed',true)
  }
  update(true)
}
get('reset').onclick=reset
get('initial').onclick=()=>{state.apart=0;setPose('rest')}
get('bones').onclick=()=>{state.bones=!state.bones;get('bones').setAttribute('aria-pressed',state.bones);update()}

stage.onpointerdown=e=>{
  stop();update()
  stage.setPointerCapture(e.pointerId)
  drag={x:e.clientX,y:e.clientY,pan:e.shiftKey||e.button===2}
}
stage.onpointermove=e=>{
  if(!drag)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  drag.x=e.clientX;drag.y=e.clientY
  if(drag.pan)state.pan=[state.pan[0]+dx*(viewer.hasGPU?2:1)/stage.clientWidth,state.pan[1]+dy/stage.clientHeight]
  else{state.yaw=wrap(state.yaw+.5*dx);state.pitch=limit(state.pitch-.36*dy,-90,90)}
  update()
}
stage.onlostpointercapture=()=>{drag=null;update()}
stage.oncontextmenu=e=>e.preventDefault()
stage.ondblclick=reset
stage.onwheel=e=>{
  e.preventDefault()
  state.zoom=limit(state.zoom*Math.exp(-e.deltaY*.001),60,370);update()
}
stage.onkeydown=e=>{
  const dir={ArrowLeft:[-5,0],ArrowRight:[5,0],ArrowUp:[0,5],ArrowDown:[0,-5]}[e.key]
  if(!dir)return
  stop();e.preventDefault()
  state.yaw=wrap(state.yaw+dir[0]);state.pitch=limit(state.pitch+dir[1],-90,90);update()
}
function save(name,data,type='text/plain'){
  const link=document.createElement('a')
  link.download=name
  link.href=URL.createObjectURL(new Blob([data],{type}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
function capture(){
  stop()
  viewer.load(state)
  viewer.draw(state)
  update(true)
}
get('motion').onclick=()=>{capture();save('躯干姿势.motion.json',draft(),'application/json')}
get('svg').onclick=()=>{capture();save(modes[state.mode]+'.svg',viewer.vector(),'image/svg+xml')}
get('mtl').onclick=()=>save(mtlName,fabrics())
get('obj').onclick=()=>{
  capture()
  save(modes[state.mode]+'.obj',garmentObj(viewer.parts()))
  get('msg').textContent='OBJ 保留三维坐标。另存 MTL 到相同目录即可着色。'
}
function restore(){
  stop()
  Object.assign(state,camera,initial.view,{pose:{...initial.view.pose},apart:0,bones:false})
  get('bones').setAttribute('aria-pressed',false)
  update(true)
}
get('home').onclick=restore
get('load').onclick=()=>get('poseFile').click()
get('poseFile').onchange=async event=>{
  const field=event.target
  if(!field.files.length)return
  try{
    const data=JSON.parse((await field.files[0].text()).replace(/^\uFEFF/,''))
    const view=request(data,!!size)
    stop()
    state.pose=view.pose
    state.id=view.id
    state.apart=0
    get('msg').textContent=data.frames?.length>1?'已读入动作第 1 帧。':'已载入姿势，观察角度保持不变。'
    update(true)
  }catch(error){
    get('msg').textContent='保留当前姿势。'+error.message
  }finally{field.value=''}
}
new ResizeObserver(()=>update()).observe(stage)
restore()
