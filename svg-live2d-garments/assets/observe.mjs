import {pattern} from './pattern.mjs'
import {cut,drape,panels,degrees,distance} from './cloth.mjs'
import {sleeveSvg,skirtSvg} from './ink.mjs'
const el=id=>document.getElementById(id)
const label=(id,text)=>{el(id).textContent=text}
let data,base,playing=false,start=0,frame=0,previous
function display(lift,bend,armLag,skirtLag){
  const arm=drape(data.sleeve,base,lift,armLag)
  const skirt=panels(data.skirt,bend,skirtLag)
  el('a').innerHTML=sleeveSvg(data,arm,lift)
  el('b').innerHTML=skirtSvg(data,skirt,bend)
  const angle=degrees(lift)*Math.PI/180
  const xs=arm.rim.map(([x,y])=>x*Math.cos(angle)+y*Math.sin(angle))
  const length=arm.rim.reduce((sum,p,i,a)=>sum+distance(p,a[(i+1)%a.length]),0)
  label('angle',degrees(lift).toFixed(1)+'°')
  label('flex',Math.round(bend*100)+'%')
  label('rim',length.toFixed(2))
  label('span',(Math.max(...xs)-Math.min(...xs)).toFixed(1))
  label('fold',arm.amp.toFixed(1))
}
function tick(now){
  frame=0
  if(playing){
    const u=(1-Math.cos((now-start)*Math.PI/2700))/2
    el('lift').value=Math.round(100*u)
    el('bend').value=Math.round(100*u*u)
  }
  const a=el('lift').valueAsNumber/100,b=el('bend').valueAsNumber/100
  const decay=previous?Math.exp(-(now-previous.time)/170):0
  const delay=(key,v)=>v+((previous?.[key]??v)-v)*decay
  previous={a:delay('a',a),b:delay('b',b),time:now}
  const da=previous.a-a,db=previous.b-b
  const settling=Math.abs(da)+Math.abs(db)>.0005
  display(a,b,settling?da*.11:0,settling?db*.075:0)
  if(playing||settling)schedule()
}
function schedule(){if(!frame)frame=requestAnimationFrame(tick)}
function play(state){
  playing=state
  label('play',playing?'暂停动作':'演示动作')
  if(state)start=performance.now()-Math.acos(1-el('lift').valueAsNumber/50)*2700/Math.PI
  schedule()
}
function reset(){
  previous=null
  el('lift').value=40
  el('bend').value=32
  play(false)
}
function load(next){
  data=pattern(next)
  base=cut(data.sleeve)
  label('name',data.name)
  label('waist',data.skirt.waistHalf)
  label('split',Math.round(data.skirt.opening*100)+'%')
  label('count',data.skirt.pleats)
  label('error','')
  reset()
}
for(const id of ['lift','bend'])el(id).oninput=()=>play(false)
el('reset').onclick=reset
el('play').onclick=()=>play(!playing)
for(const [id,cls] of [['see','xray'],['guides','no-body']]){
  el(id).onclick=()=>el(id).setAttribute('aria-pressed',document.body.classList.toggle(cls))
}
el('file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  try{load(JSON.parse(await file.text()))}catch(err){label('error',err.message)}
  e.target.value=''
}
for(const [id,key] of [['export-arm','a'],['export-leg','b']]){
  el(id).href='#'
  el(id).onclick=event=>{
    event.currentTarget.href='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(el(key).innerHTML)
  }
}
load(JSON.parse(el('pattern').textContent))
