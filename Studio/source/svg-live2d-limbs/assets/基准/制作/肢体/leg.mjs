import {shinEdge} from './shin.mjs'
import {add,rad,clamp} from '../手模/skeleton.mjs'
import {around,rotation,interpolate,mul,rotate,unitTo,move,ease} from './axes.mjs'
import {legPose} from './leg-pose.mjs'
import {legSurface,surface,socket} from './sections.mjs'
import {makeBoot} from './boot.mjs'
import {makeFoot} from './foot.mjs'

const boot=makeBoot()
const feet=Object.fromEntries(['L','R'].map(s=>[s,[makeFoot(s,0),makeFoot(s,1)]]))
const anatomicalSide=side=>side==='L'?'R':'L'

function boundTurn(start,end){
  const product=start.reduce((sum,n,i)=>sum+n*end[i],0)
  const theta=2*Math.acos(clamp(Math.abs(product),0,1))
  // 复合转角太大会把鞋跟反折进小腿。到达极限前连续压低增益。
  const soft=26*rad,span=20*rad
  if(theta<soft)return end
  const half=(soft+span*Math.tanh((theta-soft)/span))*.5
  const a=Math.sin(theta/2-half)/Math.sin(theta/2),b=Math.sin(half)/Math.sin(theta/2)
  return start.map((v,i)=>a*v+b*end[i]*Math.sign(product))
}

// 踝轴先绑定小腿，再叠加内外转、勾绷和侧摆。筒口贴胫骨，脚和鞋分别取同一个变换。
function ankleFrame(solve,read,yaw){
  const {joint,end}=solve
  const shin=unitTo(joint,end),bend=Math.atan2(shin[2],shin[1])/rad
  const base=around(shin,yaw)
  const heel=read('toePitch')-clamp(bend*.94,-38,32)
  const foot=boundTurn(base,mul(rotation(2,-read('ankle')),mul(base,rotation(0,heel))))
  return p=>{
    const q=interpolate(base,foot,ease((p[1]+102)/113))
    return add(end,rotate(q,p))
  }
}

export function legModel(pose,side){
  const read=key=>pose[key+side]??0
  const solve=legPose(side,pose)
  const yaw=read('toeYaw')+(side==='R'?7:-1)+.52*read('thighTurn')
  const project=ankleFrame(solve,read,yaw)
  const foot=move(feet[anatomicalSide(side)][solve.bare?0:1],project)
  const shoe=boot.map(m=>move(m,project))
  const rings=legSurface(solve,yaw).slice(0,-4)
  const rim=foot.rim.map(i=>foot.vertices[i])
  const shin=socket(surface(rings,'大腿与小腿'),rim)
  const mask=socket(surface(rings.slice(-3),'靴口遮挡'),rim)
  mask.color=0
  return {solve,shin,foot,shoe,mask,rings:rings.slice(2),tip:project([0,solve.bare?57:110,solve.bare?148:124])}
}

export function legPaths(model,draw,full=false){
  const {solve,shin,foot,shoe,mask}=model
  // 站在角色面前看脚时有轻微俯角，留在画稿投影内，独立网格的鞋跟与前掌可以同时落地。
  const place=p=>{
    const q=solve.toScene(p)
    q[1]+=ease((p[1]-solve.end[1]+131)/143)*(p[2]-solve.end[2])*.246
    return q
  }
  const visible=solve.bare||full||solve.joint[1]<82||solve.end[1]-solve.joint[1]<92
  const project=m=>{
    const part=move(m,place)
    if(solve.side==='L')part.faces=part.faces.map(f=>[f[0],...f.slice(1).reverse()])
    return part
  }
  let skin
  if(visible){
    skin=draw([project(shin),project(foot)],{joined:true,contrast:8,radius:3})
  }else skin={edge:shinEdge(shin,place),crease:''}
  const trim=solve.bare&&!full?{colors:[],edge:'',crease:''}:
    draw([project(mask),...shoe.map(project)],{contrast:14})
  return {skin,trim}
}
