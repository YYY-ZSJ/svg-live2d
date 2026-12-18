import {renderer} from './render.mjs'
import {views,handNames} from './poses.mjs'
import {alphaAt} from './layers.mjs'

const $=id=>document.getElementById(id)
const mixes={joint:'关节',skin:'肌理',cloth:'布料'}
const guidance={
  knee:[['下缘两侧收拢','髌骨下方两笔向内收，正中留出一条肤色。转向膝窝，颜色缩成浅而短的横向过渡。'],
    ['区分骨面和窝','转到侧面，外缘的暖色沿骨面退掉。屈膝时观察前侧的留白和后侧的压缩。'],
    ['横向短弧','膝窝只留一段微斜的扁弧，两端自然消失。膝盖正面那两笔在背面应当看不到。']],
  elbow:[['内侧轻折','顺着小臂画一段浅弧，弯曲时肘窝更窄。整条胳膊的轮廓保持不变。'],
    ['顺着骨轴转','让暖色跟随前臂转向，屈侧收短，伸侧展开。侧看时留意色块有没有滑到手臂外。'],
    ['肘尖留亮','把颜色放在肘尖两侧，中央留出骨点。用色减到零时，肘部的外轮廓仍然成立。']],
  hand:[['九处落笔','拇指只取一个指间关节，其余每指两个。指尖一节用色更轻，五个掌指关节都留白。'],
    ['握拳看遮挡','握拳后，折到后面的指节只在露出的部分显色。指根、手掌和甲面都要保持原来的肤色或甲色。'],
    ['掌面轻一点','掌侧的暖色集中在短折面，掌纹独立保留。打开「只看着色范围」检查各指之间是否串色。']],
  torso:[['让肌腹留白','锁骨顺肩线向外退色，胸廓下缘用弧线收住，肋弓和腹中线更淡。大块平面保留肤色。'],
    ['转折跟着体面走','肌理的位置在未变形的表面上定义。侧转时近侧展开，远侧自然缩短并被遮挡。'],
    ['肩胛与脊沟','沿肩胛内缘落短斜笔，背中线用细长、断续的浅色。两侧肌腹保留完整底色。']],
  cloth:[['分开算两种材质','皮肤暖色止于衣缘。布料沿剪裁方向另画浅紫灰的张力弧，金边不染色。'],
    ['转身看衣缘','转动角度，观察肩颈与上衣的边界。前方布片会遮住皮肤上的结构色。'],
    ['背面保留平涂','背片没有正面的张力弧。检查肩胛处的血色只留在露出的皮肤上。']],
  flat:[['两端收细','每条肌肉弧由起点、终点、弧高和半径控制。袖口压在血色上方，改变肤色时可单独校准颜色和强度。'],
    ['给指段限定范围','只有两节指间关节能显色。手指根部在允许区之外，指甲单独覆盖。此例直接使用分层 SVG。'],
    ['换角色对位','以肘心和前臂方向点为基准。镜像反转弧线的弯向，深色底上换用低明度的红棕。检查袖边、骨点和留白。']]
}
// 手动拖动时，说明与当前可见面同步。
function guideIndex(kind,index,yaw,pose){
  if(kind==='flat')return index
  const angle=Math.abs(yaw)
  if(kind==='hand')return pose===2?1:angle>90?0:2
  const [front,back]={knee:[42,122],elbow:[42,125],torso:[27,126],cloth:[27,126]}[kind]
  return angle<front?0:angle>back?2:1
}
function choices(root,labels,select){
  root.replaceChildren(...labels.map((label,i)=>{
    const button=document.createElement('button')
    button.textContent=label
    button.onclick=()=>select(i)
    return button
  }))
}
function active(root,index){
  Array.from(root.children).forEach((el,i)=>el.setAttribute('aria-pressed',String(i===index)))
}
function variant(svg,gain,only=false){
  const doc=new DOMParser().parseFromString(svg,'image/svg+xml')
  if(doc.querySelector('parsererror'))throw new Error('画稿解析失败')
  const palette=[]
  for(const g of doc.querySelectorAll('[data-wash]')){
    const a=alphaAt(g.getAttribute('fill-opacity'),gain)
    g.setAttribute('fill-opacity',a)
    const count=[...g.children].filter(p=>p.getAttribute('d')!=='M0 0').length
    palette.push([g.dataset.wash,g.getAttribute('fill'),a,count,g.children.length])
  }
  if(only)for(const p of doc.querySelectorAll('path')){
    if(p.closest('defs,[data-wash]'))continue
    p.setAttribute('fill-opacity',0)
    p.setAttribute('stroke-opacity',0)
  }
  return {svg:new XMLSerializer().serializeToString(doc.documentElement),palette}
}
function present(img,svg){
  const prev=img.getAttribute('src')
  img.src=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}))
  if(prev)URL.revokeObjectURL(prev)
}

export function start(){
  const render=renderer(),flat=JSON.parse($('flat-data').textContent),keys=Object.keys(views)
  let kind,index,raw,frame
  const angle=$('angle'),bend=$('bend'),gesture=$('gesture'),weight=$('weight'),isolate=$('isolate')
  const mode=()=>views[kind].modes[index]
  function adjust(){
    const gain=weight.valueAsNumber/100
    const {svg,palette}=variant(raw,gain,isolate.checked)
    present($('after'),svg)
    $('after-label').textContent=isolate.checked?'着色范围':kind==='cloth'?'分材质叠色':'叠加血色'
    $('percent').textContent=weight.value+'%'
    $('download').href=$('after').src
    $('download').download=[views[kind].title,kind==='flat'?mode()[0]:angle.value+'度',isolate.checked?'范围':'着色'].join('-')+'.svg'
    $('formula').innerHTML=palette.map(([k,c,a,count,total])=>'<div class="mix"><span><i style="background:'+c+'"></i>'+mixes[k]+' · '+count+'/'+total+' 层</span><code>'+c+' × '+Number((a*100).toFixed(2))+'%</code></div>').join('')
  }
  function refresh(){
    const pose=kind==='hand'?gesture.selectedIndex:bend.valueAsNumber
    raw=kind==='flat'?flat[index]:render(kind,angle.valueAsNumber,pose)
    present($('before'),variant(raw,0).svg)
    adjust()
    $('yaw').textContent=angle.value+'°'
    $('level').textContent=bend.value+'%'
    const guide=guidance[kind][guideIndex(kind,index,angle.valueAsNumber,pose)]
    if(kind!=='flat')active($('modes'),views[kind].modes.findIndex(([,yaw,p])=>yaw===angle.valueAsNumber&&(!views[kind].control||pose===p)))
    $('focus').textContent=guide[0]
    $('hint').textContent=guide[1]
    $('status').textContent=kind==='flat'?'平面标记 · 局部裁剪':'网格投影 · 可编辑 SVG'
  }
  function choose(i){
    index=i
    active($('modes'),i)
    const [,yaw,pose]=mode()
    angle.value=yaw
    if(kind==='hand')gesture.selectedIndex=pose
    else bend.value=pose
    refresh()
  }
  function section(i){
    kind=keys[i]
    const v=views[kind]
    $('heading').textContent=v.title
    active($('tabs'),i)
    choices($('modes'),v.modes.map(m=>m[0]),choose)
    $('view').hidden=kind==='flat'
    $('flex').hidden=!['knee','elbow'].includes(kind)
    $('bend-name').textContent=v.control??''
    $('hand').hidden=kind!=='hand'
    choose(0)
  }
  choices($('tabs'),keys.map(k=>views[k].title),section)
  handNames.forEach(n=>gesture.add(new Option(n)))
  $('reset').onclick=()=>{weight.value=100;isolate.checked=false;choose(0)}
  for(const input of [angle,bend,gesture])input.oninput=()=>{
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(refresh)
  }
  weight.oninput=adjust
  isolate.onchange=adjust
  section(0)
  if(location.hash==='#check')import('wash/probe.mjs').then(m=>m.run($('audit')))
}
