import {thumbFanRange} from './controls.mjs'

// 手模坐标从腕心沿中指为 X，横向朝小指为 Y，掌心朝镜头为 Z。与原手稿同尺寸。
export const rad=Math.PI/180
export const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(v,hi))
export const mix=(a,b,t)=>a+(b-a)*t
export const add=(p,v,k=1)=>[p[0]+k*v[0],p[1]+k*v[1],p[2]+k*v[2]]
export const norm=v=>{const d=Math.hypot(...v)||1;return v.map(n=>n/d)}
export const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
export const between=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t))

export const digitNames=['thumb','index','middle','ring','little']
const extension=[-18,-4,11,28],restYaw=[3.15,.65,-1.7,-4.3],cup=[.8,.2,.8,1.62]
const fistY=[-21,-5.65,8.74,21.85],softY=[-21.4,-6.92,8.05,21.45]
function direction(yaw,bend){
  const c=Math.cos(bend*rad),s=Math.sin(bend*rad)
  return [Math.cos(yaw*rad)*c,Math.sin(yaw*rad)*c,s]
}
function chain(base,axes,lengths,nails){
  const joints=[base]
  for(let i=0;i<3;i++)joints.push(add(joints[i],axes[i],lengths[i]))
  return {joints,axes,nails}
}
function finger(origin,lengths,i,pose){
  const curl=pose[digitNames[i+1]],gather=curl**1.6
  const open=pose.spread*(1-gather)
  const yaw=mix(restYaw[i]*(1-gather),extension[i],open)
  const y=mix(mix(softY[i],origin[1],open),fistY[i],gather)
  const base=[origin[0]-cup[i]*gather*1.4,y,origin[2]+cup[i]*gather*3.6+[7,5.05,5.8,3.95][i]*gather]
  const mcp=mix(-7.5+i*.38,[85,82,85,88][i],curl)
  const pip=mix(2,[92,98,94,90][i],Math.sin(curl*1.33)/Math.sin(1.33))
  const dip=mix(-6,[81,75,74,72][i],curl**1.16)
  const angles=[mcp,mcp+pip,mcp+pip+dip]
  // 指尖沿掌弓向内收，小指比食指偏转得多。
  const arc=curl**2*[0,6,9.5,13.5][i]
  const axes=angles.map((bend,j)=>direction(yaw*(1-j*.65*curl)+(j?1:.4)*arc,bend))
  const side=direction(yaw+90,0)
  const nails=axes.map(a=>norm(cross(side,a)))
  return chain(base,axes,lengths,nails)
}

function thumb(origin,lengths,pose){
  const {thumb:bend,oppose:op,thumbFan}=pose
  const grip=Math.max(pose.index*.72,pose.middle,pose.ring*.9)
  const open=thumbFan*thumbFanRange*(1-op)
  // 拇指张得较大时，首节向掌外打开，末节沿指腹的弧线略回翘。
  const reach=clamp((open-.85)/.75)
  const bridge=op*Math.max(0,pose.middle-pose.index)
  const crossPalm=op*Math.max(0,pose.ring-pose.middle)*clamp((.64-pose.middle)/.48)
  const arch=Math.sin(Math.PI*op)*grip
  const press=grip*op
  // 指尖收向掌心时拇指先让开食指，指腹落下后再搭上去。
  const swing=Math.sin(Math.PI*clamp((pose.index-.28)/.65))*press**.52
  const clear=Math.sin(Math.PI*pose.middle)*bridge
  // 四指握住后，拇指越过食指，最后落在食指和中指交界处。
  const close=clamp((Math.min(pose.index,pose.middle)-.72)/.215)
  const wrap=close*close*(3-2*close)*clamp((op-.42)/.51)
  const lift=4*wrap*(1-wrap)
  const base=add(origin,[1.4,-6.8+10*crossPalm,6.5],press)
  const aim=direction(
    -32-23*open-7*op+10*bridge+24*crossPalm-4*arch+5.4*wrap,
    12+14*op+15*press+2*arch+10*crossPalm+1.55*wrap+1.3*lift)
  const middle=direction(
    -15-24*open+6*reach+17*op+3*bend+26*bridge+49*crossPalm-14*arch-23*swing-24*clear+15.5*wrap,
    5+12*op+24*press+5*arch+9*bridge+16*crossPalm+14*swing+22*clear+13.15*wrap+13*lift)
  const tip=direction(
    -8-22*open-15*reach+20*op+37*bend+16*bridge+31*crossPalm-10*arch-15*swing+19*wrap,
    -6+20*op-bend-21*bridge+5*crossPalm+12*arch+16*swing-7.9*wrap+6*lift)
  const nails=[.42,.8,1].map(t=>norm([-.16+op*.56*t,-1+.29*op*t,-.38+.18*open+1.34*op*t]))
  return chain(base,[aim,middle,tip],lengths,nails)
}

export function skeleton(mesh,pose){
  return mesh.joints.map((chain,k)=>{
    const lengths=chain.slice(1).map((p,i)=>Math.hypot(...add(p,chain[i],-1)))
    return k?finger(chain[0],lengths,k-1,pose):thumb(chain[0],lengths,pose)
  })
}

// 先绕前臂轴翻掌，再向镜头俯仰，最后在画面内转腕。
export function projection(turn,tilt,wrist=0){
  const a=turn*rad,b=tilt*rad,c=Math.cos(a),s=Math.sin(a),u=Math.cos(b),v=Math.sin(b)
  const e=Math.cos(wrist*rad),f=Math.sin(wrist*rad)
  return ([x,y,z])=>{
    const h=y*s+z*c
    const l=u*x-v*h,r=y*c-z*s
    return [e*l+f*r,e*r-f*l,v*x+u*h]
  }
}
