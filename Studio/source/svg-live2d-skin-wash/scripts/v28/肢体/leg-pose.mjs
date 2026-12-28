import {foot,knee,sockets,mirror,radians,limit} from '../动作/joints.mjs'
import {norm,add,cross} from '../手模/skeleton.mjs'

const dist=([x,y],[u,v])=>Math.hypot(x-u,y-v)
const forwardFlex=14
const rest=Object.fromEntries(['L','R'].map(side=>{
  const a=sockets[side],b=knee[side],c=foot[side]
  return [side,[Math.hypot(dist(a,b),forwardFlex),Math.hypot(dist(b,c),forwardFlex)]]
}))

// 两段定长骨对准脚踝。沿髋踝线的垂面旋转膝盖，避免抬脚时压扁小腿。
export function legPose(side,pose){
  const k=mirror(side),read=key=>pose[key+side]??0
  const [hx,hy]=sockets[side],[x,y]=foot[side]
  const hip=[hx+(pose.hipX??0),hy+(pose.hipY??0)+k*(pose.hipRoll??0),0]
  const [a,b]=rest[side],lift=read('lift')
  const bare=pose['shoe'+side]<.5
  const dx=k*(x-hip[0])+read('step'),dz=read('stride')
  const dy=y-hip[1]-lift+(bare?44:0)
  const reach=Math.hypot(dx,dy,dz)
  const outward=k*(knee[side][0]-hx-(x-hx)*a/(a+b))+read('knee')+.09*lift+.30*(pose.hipY??0)
  const spread=Math.min(Math.abs(outward)*1.04,.76*a)
  const room=Math.sqrt(a*a-spread*spread)+Math.sqrt(b*b-spread*spread)
  // 侧迈超过余量时，允许脚跟随可达弧上升。负重脚仅补偿足底高度与站距。
  const extra=(bare?44:0)+Math.min(24,Math.max(0,reach-room)*.84)
  const end=[dx,Math.min(dy,Math.sqrt(Math.max(0,(room+extra)**2-dx*dx-dz*dz))),dz]
  const d=Math.hypot(...end),axis=norm(end)
  const scale=Math.max(1,d/room)
  const u=((a*a-b*b)*scale*scale+d*d)/(2*d)
  const radius=Math.sqrt(Math.max(0,a*a*scale*scale-u*u))
  const across=norm([axis[1],-axis[0],0]),front=cross(across,axis)
  const turn=radians(read('thighTurn'))
  const pole=limit(Math.asin(limit(outward/Math.max(1,radius*across[0]),-.995,.995))+turn,-1.49,1.49)
  const joint=add(add(add([0,0,0],axis,u),across,Math.sin(pole)*radius),front,Math.cos(pole)*radius)
  const toScene=([x,y,z])=>[hip[0]+k*x,hip[1]+y,z]
  return {side,hip,joint,end,toScene,bare,turn,axis,pole}
}
