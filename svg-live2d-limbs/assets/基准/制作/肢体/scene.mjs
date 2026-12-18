import {adjust} from './proportions.mjs'
import {kneePlane} from './joint-form.mjs'
import {armModel} from './whole-arm.mjs'
import {legModel} from './leg.mjs'
import {camera,move,sub} from './axes.mjs'
import {vectorize} from './vector.mjs'
import {bootSVG,skinSVG} from './finish.mjs'
import {add} from '../手模/skeleton.mjs'

// 角色左右由动作台的画面方向换算。镜像时同时改变面序，保证导出的法线朝外。
export function mirrored(part){
  return {...move(part,([x,y,z])=>[-x,y,z]),faces:part.faces.map(f=>[f[0],...f.slice(1).reverse()])}
}
export const sides={L:'角色右侧',R:'角色左侧'}
export const titles={arm:'完整手臂',leg:'完整腿部',foot:'脚与靴'}
export const modes={apart:'分开看',bare:'只看脚',shoe:'只看靴',worn:'穿着'}
export function scene(pose,side,kind,mode='worn',shape){
  return adjust(original(pose,side,kind,mode),kind,shape)
}
function original(pose,side,kind,mode){
  const flip=side==='L'
  const present=p=>flip?[-p[0],p[1],p[2]]:p
  const shift=(m,delta)=>move(m,p=>add(p,delta))
  const place=m=>flip?mirrored(m):m
  if(kind==='arm'){
    const {body,hand,joint,end}=armModel(pose,side)
    return {skin:[body,hand].map(place),shoe:[],bones:[[0,0,0],joint,end].map(present)}
  }
  const leg=kind==='leg',bare=leg?pose['shoe'+side]<.5:mode==='bare'
  const {foot,shin,shoe,mask,solve,tip}=legModel({...pose,['shoe'+side]:bare?0:1},side)
  const {joint,end}=solve
  if(leg)shin.plane=kneePlane(solve)
  if(leg)return {skin:[shin,foot].map(place),shoe:bare?[]:shoe.map(place),mask:bare?null:place(mask),
    bones:[[0,0,0],joint,end,tip].map(present)}
  const apart=mode==='apart',worn=mode==='worn'
  const offset=sub([0,0,0],end)
  const group=worn?[{...mask,color:1},foot]:mode==='shoe'?[]:[foot]
  return {
    apart,skin:group.map(m=>place(shift(m,offset))),
    shoe:bare?[]:shoe.map(m=>place(shift(m,offset))),
    mask:worn?place(shift(mask,offset)):null,
    bones:[end,tip].map(p=>present(add(p,offset)))
  }
}

export function viewScene(model,yaw,pitch){
  const project=camera(yaw,pitch)
  const gap=model.apart?107*(model.apartScale??1):0
  const place=dx=>p=>add(project(p),[dx,0,0])
  const skin=model.skin.map(m=>move(m,place(-gap))),shoe=model.shoe.map(m=>move(m,place(gap)))
  return {skin,shoe,mask:model.mask&&move(model.mask,project),
    bones:model.bones.map(place(-gap)),shoeBones:gap?model.bones.map(place(gap)):null}
}

export function frameOf({skin,shoe},aspect=1,padding=1.13){
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  for(const mesh of [...skin,...shoe])for(const [x,y] of mesh.vertices){
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
  }
  const w=Math.max(right-left,(bottom-top)*aspect)*padding,h=w/aspect
  const origin=[(right+left)/2,(top+bottom)/2]
  return {w,h,origin,box:[origin[0]-w/2,origin[1]-h/2,w,h]}
}

export function pen(scale=1.65){
  const draw=vectorize(scale)
  return part=>{
    const {skin,shoe,mask,bones}=part
    const joint=bones.length>2,arm=bones.length===3
    const lines=skin.length&&draw(skin,{joined:joint,contrast:arm?10:6,radius:1.8})
    const colors=lines?skinSVG(lines):''
    const boot=shoe.length&&draw(mask?[mask,...shoe]:shoe,{contrast:14})
    const trim=boot?bootSVG(boot):''
    return '<g stroke-linecap="round" stroke-linejoin="round"><g id="anatomy">'+colors+'</g><g id="boot">'+trim+'</g></g>'
  }
}
