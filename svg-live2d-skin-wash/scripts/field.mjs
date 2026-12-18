import {blankWash,contours,falloff} from './v28/手模/wash.mjs'
import {knee,elbow,kneeWidth,elbowWidth} from './v28/肢体/joint-ink.mjs'
import {pigment} from './v28/手模/knuckles.mjs'

const shapes={knee:[knee,kneeWidth],elbow:[elbow,elbowWidth],ip:[pigment,8],pip:[pigment,8],dip:[pigment,8]}
const finite=Number.isFinite
const point=p=>Array.isArray(p)&&p.length===2&&p.every(finite)
function requireMark(ok,label){if(!ok)throw new Error('标记无效 · '+label)}
function direction([x,y]){
  const length=Math.hypot(x,y)
  requireMark(length>0,'方向长度必须大于零')
  return [x/length,y/length,length]
}

// 肌肉转折线的两个端点只管走向。中段偏移由 bow 决定，沿横纵两个方向都退至零。
function arc({from,to,radius,bow=0,peak=5}){
  requireMark(point(from)&&point(to)&&finite(radius)&&radius>0&&finite(bow),'弧线端点、半径或弧高')
  requireMark(finite(peak)&&peak>0&&peak<=blankWash().length,'弧线峰值')
  const [a,b,length]=direction([to[0]-from[0],to[1]-from[1]])
  return (x,y)=>{
    const u=x-from[0],v=y-from[1],t=(a*u+b*v)/length
    if(t<=0||t>=1)return 0
    const h=4*t*(1-t),d=(a*v-b*u-bow*h)/radius
    return peak*h*h*falloff(d*d)
  }
}

function anchor({kind,center,axis,halfWidth,face,bend=0,stretch=1,little=false},allow){
  requireMark(Object.hasOwn(shapes,kind),'只支持 knee / elbow / ip / pip / dip / arc，禁止给掌指关节着色')
  const [shade,base]=shapes[kind]
  requireMark(shade!==pigment||allow,'指间关节需要独立的指段白名单 allow')
  requireMark(point(center)&&point(axis)&&finite(halfWidth)&&halfWidth>0,'中心、轴线或半宽')
  requireMark(finite(face)&&Math.abs(face)<=1&&finite(bend)&&bend>=0&&bend<=1,'朝向或屈曲量')
  requireMark(finite(stretch)&&stretch>=1&&stretch<=3&&typeof little==='boolean','伸展系数或小指标志')
  const [a,b]=direction(axis),scale=base/halfWidth
  const frame={bend,stretch,thumb:kind==='ip',distal:kind==='dip',little}
  return (x,y)=>{
    const u=(x-center[0])*scale,v=(y-center[1])*scale
    const side=b*u-a*v,along=a*u+b*v
    if(Math.abs(side)>base*1.5||Math.abs(along)>base*2)return 0
    // 平稿缺少深度，以截面的正反向与边缘转折估计。精确旋转用网格版。
    const depth=base*face*Math.sqrt(Math.max(0,1-(side/base)**2))
    return shade(side,along,depth,frame)
  }
}

export function field({box,pitch,marks,allow,material}){
  requireMark(Array.isArray(box)&&box.length===4&&box.every(finite)&&box[2]>0&&box[3]>0,'局部计算框 box')
  requireMark(finite(pitch)&&pitch>0&&Array.isArray(marks)&&marks.length>0,'步长或标记列表')
  requireMark(material!=='cloth'||marks.every(m=>m.kind==='arc'),'衣物只能独立画张力弧')
  const brush=marks.map(m=>m.kind==='arc'?arc(m):anchor(m,allow))
  const [x,y,w,h]=box,n=Math.ceil(w/pitch)+3,rows=Math.ceil(h/pitch)+3
  requireMark(n*rows<=4_000_000,'采样过密，缩小计算框或增大 pitch')
  const grid=new Float32Array(n*rows),paths=blankWash()
  // 同一部位的多笔先取并集。直接拼接同阶路径会因 evenodd 在交叠处打洞。
  for(let j=1;j<rows-1;j++)for(let i=1;i<n-1;i++){
    const px=x+(i-1)*pitch,py=y+(j-1)*pitch
    let value=0
    for(const sample of brush)value=Math.max(value,sample(px,py))
    requireMark(finite(value),'出现非数值色阶')
    grid[j*n+i]=value
  }
  contours(grid,n,x-pitch,y-pitch,pitch,paths)
  requireMark(paths.some(Boolean),'采样为空，检查 box、pitch 和坐标系')
  return paths
}
