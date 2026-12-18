import {portrait,neutral} from './face/portrait.mjs'
import {design,clamp} from './face/drawing.mjs'
const el=id=>document.getElementById(id)
const state={...neutral},stage=el('stage')
let cfg=design(JSON.parse(el('config').textContent))
let prev=0,lag=0,request=0,blinkAt=null,follow=true
function draw(time){
  request=0
  const seconds=Math.max(0,time-prev)/1000
  prev=time
  lag+=(state.turn-lag)*(1-Math.exp(-seconds/.16))
  state.lag=clamp(lag-state.turn,-1,1)
  let blink=state.blink
  if(blinkAt!==null){
    const t=clamp((time-blinkAt)/285)
    blink+=Math.sin(t*Math.PI)**2*(1-blink)
    if(t===1)blinkAt=null
  }
  if(Math.abs(state.lag)<.001){lag=state.turn;state.lag=0}
  stage.innerHTML=portrait(cfg,{...state,blink})
  if(state.lag||blinkAt!==null)schedule()
}
function schedule(){if(!request)request=requestAnimationFrame(draw)}
function set(key,value){
  state[key]=value
  const input=el(key)
  input.value=Math.round(value*100)
  el(key+'Value').textContent=input.value
}
const labels={turn:'转头',nod:'俯仰',gaze:'眼球',blink:'闭眼',open:'张嘴',round:'圆唇',smile:'嘴角'}
for(const [k,v] of Object.entries(labels)){
  const min=['open','blink','round'].includes(k)?0:-100
  el('controls').insertAdjacentHTML('beforeend','<label for="'+k+'">'+v+'<output id="'+k+'Value"></output></label><input type="range" id="'+k+'" min="'+min+'" max="100">')
  el(k).oninput=()=>{if(!request)prev=performance.now();set(k,el(k).valueAsNumber/100);schedule()}
}
function reset(){
  el('title').textContent=cfg.name
  el('error').textContent=''
  for(const k of Object.keys(labels))set(k,neutral[k])
  lag=0
  blinkAt=null
  schedule()
}
stage.onpointermove=e=>{
  if(!follow)return
  const r=stage.getBoundingClientRect()
  const x=clamp((e.clientX-r.left)/r.width)*2-1
  set('turn',x)
  set('gaze',clamp(x*1.5,-1,1))
  set('nod',clamp((e.clientY-r.top)/r.height)*2-1)
  if(!request)prev=performance.now()
  schedule()
}
el('follow').onclick=()=>el('follow').setAttribute('aria-pressed',follow=!follow)
el('blinkOnce').onclick=()=>{blinkAt=performance.now();schedule()}
el('reset').onclick=reset
el('file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  try{cfg=design(JSON.parse(await file.text()));reset()}catch(err){el('error').textContent=err.message}
  e.target.value=''
}
el('download').onclick=e=>{e.currentTarget.href='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(stage.innerHTML)}
reset()
