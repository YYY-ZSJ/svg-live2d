import {scene,viewScene,frameOf} from './制作/肢体/scene.mjs'
import {claySpace} from './制作/肢体/exchange.mjs'
import {clay} from './制作/采样/clay.mjs'
import {resolve,library,shots,sides,makeSvg} from './姿态.mjs'
const get=id=>document.getElementById(id)
const spec=JSON.parse(get('input').textContent),initial=resolve(spec)
const render=clay(get('clay')),quick=makeSvg(1.45),detail=makeSvg(3)
function choices(id,values){
  for(const [k,label] of Object.entries(values))get(id).add(new Option(label,k))
}
choices('side',sides);choices('shot',shots)
choices('action',{rest:'自然站姿',...Object.fromEntries(library.map(a=>[a.id,a.title]))})
let current,model,playing=false,last=0,patch
function update(){
  const action=get('action').value
  const shot=get('shot').value,kind=['leg','arm'].includes(shot)?shot:'foot'
  const [time,yaw,pitch]=['time','yaw','pitch'].map(k=>+get(k).value)
  current=resolve({action,pose:patch,time,yaw,pitch,shape:initial.shape})
  model=scene(current.pose,get('side').value,kind,shot,current.shape)
  get('art').innerHTML=quick(model,yaw,pitch)
  get('yawOut').value=yaw+'°';get('pitchOut').value=pitch+'°';get('timeOut').value=time.toFixed(2)+'s'
  if(!render){get('info').textContent='WebGL 不可用，右侧仍可导出';return}
  const part=viewScene(model,yaw,pitch),frame=frameOf(part,1,1.10)
  const {mesh,zoom}=claySpace(part)
  render(mesh,{size:frame.w*zoom,origin:frame.origin.map(x=>x*zoom)})
  get('info').textContent='立体结构　'+mesh.vertices.length.toLocaleString()+' 点'
}
function select(action,time,overrides){
  setPlay(false)
  get('action').value=action
  const duration=library.find(x=>x.id===action)?.duration??0
  get('play').disabled=get('time').disabled=!duration
  get('time').max=duration;get('time').value=time
  patch=overrides;update()
}
function tick(now){
  if(!playing)return
  const el=get('time')
  el.value=(+el.value+(now-last)/1000)%+el.max
  last=now;update();frame=requestAnimationFrame(tick)
}
let frame=0
function setPlay(value){
  playing=value;get('play').textContent=value?'暂停':'播放动作'
  if(value){last=performance.now();frame=requestAnimationFrame(tick)}
  else cancelAnimationFrame(frame)
}
function reset(){
  get('side').value='R';get('shot').value='arm'
  get('yaw').value=initial.yaw;get('pitch').value=initial.pitch
  select(initial.action,initial.time,spec.pose??{})
}
function download(name,content,mime){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type:mime}))
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
get('save').onclick=()=>download(sides[get('side').value]+shots[get('shot').value]+'.svg',detail(model,current.yaw,current.pitch),'image/svg+xml')
get('export').onclick=()=>download('姿势.json',JSON.stringify({...current,pose:patch},null,2),'application/json')
get('reset').onclick=reset
get('action').onchange=e=>select(e.target.value,0,{})
get('play').onclick=()=>setPlay(!playing)
for(const id of ['side','shot','yaw','pitch','time'])get(id).oninput=update
reset()
