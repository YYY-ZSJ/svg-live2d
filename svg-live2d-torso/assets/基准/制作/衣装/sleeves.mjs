import {add,cross,rad,mix,norm} from '../手模/skeleton.mjs'
import {rotate,unitTo,ease,scale,dot} from '../肢体/axes.mjs'
import {mirror,lower,upper as upperBone} from '../动作/joints.mjs'
import {fabric} from './drape.mjs'
import {strip,seal,sideName,pi,tau,blend,embroidery} from './surface.mjs'
import {lapel} from './shawl.mjs'

export const cuffSteps=72
const innerStart=30,innerSpan=32

// 沿前臂建立袖口局部基。前臂近乎朝镜头时从骨骼取横轴，避免投影分母接近零。
export function sleeveFrame(rig,side,[shoulder,elbow,wrist]){
  const k=mirror(side),p=rig.p
  const start=(upperBone.angle+p['arm'+side])*rad
  const a=(lower.angle+p['arm'+side]+p['elbow'+side])*rad
  const lateral=rotate(rig.shoulderPose,[k*Math.cos(a),-Math.sin(a),0])
  const axis=unitTo(elbow,wrist),upper=unitTo(shoulder,elbow)
  const fore=scale(norm(cross(lateral,axis)),k)
  const left=rotate(rig.shoulderPose,[k*Math.cos(start),-Math.sin(start),0])
  const face=scale(norm(cross(left,upper)),k)
  function base(x,y,z){
    return add(add(add(elbow,left,x),upper,y),face,z)
  }
  // 与 Studio 共享广袖纸样。按前臂垂直分量查袖长，把下垂方向投到袖口圆上。
  // 屈臂内侧沿两骨夹角的平分面裁短，外侧以连续圆弧接回。袖筒始终有两个开口。
  const radiusAtElbow=46
  const loose=1-ease((Math.abs(p['elbow'+side])-12)/56)
  const cosine=dot(upper,axis),divisor=Math.max(.32,1+cosine)
  const turn=(v,x,z,a)=>dot(v,x)*Math.sin(a)+dot(v,z)*Math.cos(a)
  const upEnd=a=>-7-radiusAtElbow*Math.max(0,turn(axis,left,face,a))/divisor
  const lowStart=a=>7+radiusAtElbow*Math.max(0,-turn(upper,lateral,fore,a))/divisor
  function band(a,t,d=0){
    const f=Math.sin(a),c=Math.cos(a)
    const end=upEnd(a)
    const high=Math.min(-128-46*f-3*Math.max(0,f)**8,end-23)
    const r=mix(52+6*f*f,radiusAtElbow,t)+d
    const drape=Math.max(0,-f)**3*t*loose
    return base(r*f-29*drape,mix(high,end-36*drape,t),r*c)
  }
  const tilt=Math.acos(Math.min(1,Math.max(-1,axis[1])))/rad
  const edge=fabric(tilt)
  const inv=1/Math.max(.12,Math.hypot(lateral[1],fore[1]))
  const up=ease((tilt-50)/106)
  const near=edge(1,1)[0],far=-edge(-1,1)[0],mid=edge(0,1)[1]
  // 屈肘时沿内侧弧收拢袖口，后缘同样止于滚边。
  const tuck=ease((-p['elbow'+side]-65)/58)
  function bell(a,t,rise=0){
    if(tuck){
      const i=(a/tau+1)%1*cuffSteps,end=innerStart+innerSpan
      const pull=i<innerStart?5*ease(i/innerStart):i<end?5+6*(i-innerStart)/innerSpan:11*ease((cuffSteps-i)/(cuffSteps-end))
      a-=pull*tuck*t*t*tau/cuffSteps
    }
    const sa=Math.sin(a),ca=Math.cos(a)
    const down=(lateral[1]*sa+fore[1]*ca)*inv
    const away=sa*sa*(1-Math.min(1,Math.sin(tilt*rad)*6))
    const r=mix(near,far,(1+down)*.5)
    const round=mix(radiusAtElbow,r,t**1.42)
    const depth=1-.307*t*t*(1-down*down)*(.64+.36*up)
    const radius=round*depth+rise+2.8*t*t*Math.cos(6*a)
    const normal=edge(-down,1)[1]+away*(edge(1,1)[1]-mid)
    // 袖口的前缘提高，露出前臂。外侧留平，靠身的一侧垂成尖角。
    const cuff=1-up
    const rim=normal*(1-.24*cuff)-ca*(9+14*up)+cuff*(18*Math.abs(sa*ca)+12*Math.abs(ca)**6)
    const root=lowStart(a)
    // 小臂前探时，掌面会从斜开口转出。收回靠掌的长侧，给掌根留出转动空间。
    const length=rim-.59*ease(p['depth'+side]/.42)*Math.max(0,rim-184)
    const along=mix(root,Math.max(root+22,length),t)
    const lip=cuff*t*t
    const inner=Math.max(0,-sa)**3
    const x=sa*radius+lip*(25*ca*Math.abs(ca)+14*sa)-inner*((21+21*Math.sin(pi*t))*(1-t*t)*loose-13*lip)
    const turnUnder=44*Math.max(0,-sa)**2*cuff*t**2.3
    const z=ca*(radius+lip*(12-21*ca))-turnUnder
    const q=add(add(add(elbow,lateral,x),fore,z),axis,along-41*loose*inner*(1-t)**1.71)
    q[0]+=k*t*t*rig.p.cuffs*(9+10*up)
    return q
  }
  function fold(a,t,d=0){
    const from=band(a,1,d),to=bell(a,0,d)
    const q=blend(from,to,t),v=add(q,elbow,-1)
    const span=mix(Math.hypot(...add(from,elbow,-1)),Math.hypot(...add(to,elbow,-1)),t)
    return add(elbow,norm(v),span+1.6*Math.sin(t*Math.PI))
  }
  function braid(a,t,d=0){
    const f=Math.sin(a),level=.041+.336*Math.sqrt(Math.max(0,(1+f)*.5))
    return band(a,level+t*.089,d)
  }
  return {k,base,bell,fold,band,braid,up}
}
export function sleeves(side,frame){
  const {base,bell,k,fold,band:upper,braid}=frame,name=sideName(k)
  const opts={loop:true,reverse:k<0}
  function button(x,y,z){
    const a=.595+x/49
    const r=55.5+z+.56*Math.max(0,x-7.2)
    return base(Math.sin(a)*r,-124+y,Math.cos(a)*r)
  }
  const star=(x,y,d)=>bell(.115+x*.256,.492+.144*y,d)
  const opening=u=>pi*(-.29+1.122*u)
  const edge={reverse:k<0}
  const bellMesh=strip(name+'广袖','sleeve'+side,3,19,cuffSteps,(u,t)=>bell(u*tau,t),opts)
  bellMesh.blankBack=11
  const layers=[
    ...lapel(side,frame),
    strip(name+'肘部衬布','sleeve'+side,3,9,cuffSteps,(u,t)=>fold(u*tau,t),opts),
    bellMesh,
    strip(name+'袖口滚边','sleeve'+side,5,1,44,(u,t)=>bell(opening(u),.972+.028*t,1.2),edge),
    strip(name+'袖口翻折','sleeve'+side,6,2,44,(u,t)=>bell(opening(u),1,1.2-5*t),edge),
    strip(name+'内卷边','sleeve'+side,4,2,44,(u,t)=>bell(opening(u),1-.061*t,-3.8+2*t),{reverse:k>0}),
    strip(name+'袖带','sleeve'+side,5,3,cuffSteps,(u,t)=>bell(u*tau,.47+.043*t,1.4),opts),
    strip(name+'袖中线','sleeve'+side,5,16,2,(u,t)=>bell(.115+(u-.5)*.067,t*.521,1.3),{reverse:k<0}),
    strip(name+'上袖中线','armband'+side,5,15,2,(u,t)=>upper(.115+(u-.5)*.076,.39+.61*t,1.6),{reverse:k<0}),
    strip(name+'袖弯中线','sleeve'+side,5,9,2,(u,t)=>fold(.115+(u-.5)*.075,t,1.55),{reverse:k<0}),
    embroidery(name+'袖星','sleeve'+side,6,(x,y)=>star(x,y,3.3),.309),
    embroidery(name+'袖星白芯','sleeve'+side,4,(x,y)=>star(.236*x,.247*y,4.5),.54),
    embroidery(name+'外袖四芒星','sleeve'+side,5,(x,y)=>bell(.512*pi+.188*x,.492+.137*y,2.1),.301),
    strip(name+'翻领','armband'+side,3,9,cuffSteps,(u,t)=>upper(u*tau,t),opts),
    strip(name+'翻领镶金','armband'+side,6,3,48,(u,t)=>upper(u*tau,.007+.068*t,1.4),opts),
    strip(name+'羽扣缎带','armband'+side,6,2,36,(u,t)=>braid((u*1.298-.5)*Math.PI,t,1.5),{reverse:k<0}),
    seal(name+'羽扣座','pin'+side,6,button,0,0,0,15,19,6),
    seal(name+'羽扣白珠','pin'+side,4,button,0,0,5.8,7.5,10,3.2)
  ]
  for(let i=0;i<3;i++){
    const feather=(u,t,z)=>{
      const x=7+u*(51-5*i)
      const y=-6+9.5*i-(1+14*u*u-10*i)*u+(2*t-1)*Math.sqrt(1-u*u)*9.7
      return button(x,y,z+2*i-3*u)
    }
    layers.push(strip(name+'羽片'+(i+1),'pin'+side,4,3,14,(u,t)=>feather(u*.986,t,0),{reverse:k<0}),
      strip(name+'羽缘'+(i+1),'pin'+side,6,1,14,(u,t)=>feather(u*.988,t*.15,.6),{reverse:k<0}))
  }
  return layers
}
