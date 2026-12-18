import {rad,mix} from '../手模/skeleton.mjs'
import {ease} from '../肢体/axes.mjs'
import {section,front} from './form.mjs'
import {strip,lathe,seal,sideName} from './surface.mjs'
const tau=2*Math.PI
// 领下挂颈前片与背片在腋下会合。肩上留出空隙和独立翻领的宽度。
function cut(a){
  const front=(1+Math.cos(a))*.5
  const edge=147-29*Math.cos(a)
  const back=ease(-Math.cos(a)/.49)*ease((Math.abs(Math.sin(a))-.38)/.38)
  return mix(395,401,front)+edge*Math.abs(Math.sin(a))**2.42+51*back
}
const torsoPoint=(a,y,z=0)=>section(y,a,5.3+z)
const yAt=(a,t)=>mix(cut(a),641,t)
const collar=(a,t,extra=0)=>{
  const top=371+14*Math.max(0,Math.cos(a))**7
  const bottom=421-3*Math.cos(2*a)
  const side=Math.abs(Math.sin(a))
  // 翻折沿锁骨走向止于肩根，贴住颈部转折。
  const y=mix(top,bottom-22*side**2,t)
  return section(y,a,5.2+3.6*t+extra)
}
export function bodice(){
  const pieces=[
    strip('挂颈上衣','top',3,36,80,(u,t)=>torsoPoint(u*tau,yAt(u*tau,t)),{loop:true}),
    strip('立领','collar',4,12,64,(u,t)=>collar(u*tau,t),{loop:true}),
    strip('领缘金饰','collar',6,4,64,(u,t)=>collar(u*tau,t*.26,1.25),{loop:true}),
    strip('挂颈金缘','top',5,4,104,(u,t)=>torsoPoint(u*tau,cut(u*tau)+t*8.3,1.05),{loop:true})
  ]
  for(const k of [-1,1]){
    const side=sideName(k)
    pieces.push(
      strip(side+'上襟弧线','top',6,2,42,(u,t)=>{
        const a=k*(.19+.835*u)
        return torsoPoint(a,mix(432,cut(a)+2,u)+21*Math.sin(Math.PI*u)+7.6*t,1.45)
      },{reverse:k<0}),
      strip(side+'竖向织带','top',5,32,2,(u,t)=>{
        const y=458+t*175
        const x=k*(12.1+2*Math.sin(t*4)+u*6.4)
        return [x,y,front(x,y,5.3)+1.75]
      },{reverse:k<0}),
      strip(side+'交叠织带','top',15,17,2,(u,t)=>{
        const y=543+t*79
        const x=k*(mix(-14,53,t)+4*u-2-10*Math.sin(Math.PI*t))
        return [x,y,front(x,y,5.3)+(k<0?4.8:3.3)]
      },{reverse:k<0}),
      strip(side+'公主线','top',12,18,1,(u,t)=>{
        const a=k*(.784+.058*Math.cos(Math.PI*2*t)+.021*u)
        return torsoPoint(a,511+t*100,1.05)
      },{reverse:k<0})
    )
  }

  return pieces
}

// 高开腿的连身下幅。前后腰线绕至髋侧，中央窄桥收在前后两道弧形包边之间。
export function leotard(rig){
  const pieces=[]
  const gusset=4/36
  const cut=s=>{
    const u=Math.max(0,(Math.abs(s)-gusset)/(1-gusset))
    return 876-121*(1-(1-u)**2.38)**.73
  }
  const half=(s,t,f,r=0)=>{
    const y=mix(628,cut(s),t)
    const a=f>0?s*Math.PI*.5:Math.PI-s*Math.PI*.5
    const [x,,z]=section(Math.min(y,819),a,5.3+r)
    const close=ease((y-834)/44)
    return rig.point(x*(1-.079*close),y,mix(z,(23+r)*f,close))
  }
  for(const f of [1,-1]){
    const label=f>0?'前':'后',opts={reverse:f<0}
    pieces.push(strip('连身衣'+label+'幅','top',3,22,72,(u,t)=>half(2*u-1,t,f),opts))
    for(const k of [-1,1]){
      const a=sideName(k)+label
      const point=(u,t)=>half(k*mix(gusset,1,u),.967+.033*t,f,1.45)
      if(f>0)pieces.push(strip(a+'腰下织带','top',5,24,2,(u,t)=>{
        const s=mix(.101+.062*u,.051+.034*u,ease(t))
        return half(k*s,t,f,1.45)
      },{reverse:k<0}))
      pieces.push(strip(a+'腿口包边','top',5,2,32,point,{reverse:f*k<0}))
    }
  }
  function bridge(u,t){
    const s=(2*u-1)*gusset
    const a=half(s,1,1),b=half(s,1,-1)
    return a.map((v,i)=>mix(v,b[i],t)+(i===1?3*Math.sin(Math.PI*t):0))
  }
  pieces.push(strip('连身衣底裆','top',4,8,12,bridge))
  for(const k of [-1,1]){
    pieces.push(strip(sideName(k)+'裆侧滚边','top',5,8,2,(u,t)=>{
      const [x,y,z]=bridge(k>0?1-u*.11:u*.11,t)
      return [x+k*1.25,y+1.2*u,z]
    },{reverse:k>0}))
  }
  return pieces
}

export function emblem(pendant=0){
  const pieces=[]
  const crest=(x,y,z)=>[x,446+y,60.8+y*.35+z]
  const disk=(name,c,z,w,h,d,n,r)=>pieces.push(seal(name,'badge',c,crest,0,0,z,w,h,d,n,r))
  pieces.push(seal('胸针顶扣','badge',7,crest,0,-32,-2,10.6,9,6.5,4,.69))
  disk('胸针外座',6,-8.6,30.4,28.6,13.8)
  disk('胸针瓷面',4,5,22.5,21.3,1.9)
  disk('胸针八芒星',7,6.6,21.5,20.8,2.6,8,.60)
  disk('胸针十字星',5,9,19.9,19,1.8,4,.37)
  disk('胸针青玉',8,10.7,7.6,8.7,3,4,.70)
  pieces.push(seal('胸针切面','badge',9,crest,-1.6,-1.6,13.55,3,3.9,.7,4,.6))
  const a=13.5*rad*pendant
  const drop=(x,y,z)=>[x*Math.cos(a)-y*Math.sin(a),471+x*Math.sin(a)+y*Math.cos(a),69.5+.33*y+z]
  pieces.push(seal('上菱坠','drop',6,drop,0,10,0,8.4,10.6,3.8,4,.71),
    seal('下菱坠','drop',7,drop,0,26.2,.5,5.6,7.2,3,4,.71))
  return pieces
}
const beltY=a=>631-9*Math.abs(Math.sin(a))**.85
const belt=(a,y,d=0)=>section(y,a,14+d)
export function girdle(){
  const point=(x,y,z)=>[x,y+632,z+69+.32*y]
  const jewel=(name,c,z,w,h,d)=>seal(name,'belt',c,point,0,0,z,w,h,d,4,.69)
  const back=(x,y,z)=>[-x,y+633,-58.5-z-.244*y]
  const clasp=(name,c,z,w,h,d)=>seal(name,'belt',c,back,0,0,z,w,h,d,4,.697)
  return [
    ...[-1,1].map(k=>seal(sideName(k)+'腰上折角','belt',5,
      (x,y,z)=>[k*45+x,612+y,front(k*45+x,612+y,6.7)+z],0,0,.4,18,18,3.4,4,.7)),
    lathe('环形腰封','belt',6,[-16,-10,0,10,16],(a,v)=>belt(a,beltY(a)+v),80),
    lathe('腰带嵌白','belt',4,[-8,0,8],(a,v)=>belt(a,beltY(a)+v,1.3),80),
    jewel('腰扣外座',5,-14.5,29,34,16.5),jewel('腰扣白瓷',4,2,22,25,3),
    jewel('腰扣镶边',7,4.9,16,18.6,2.9),jewel('腰扣青玉',8,7.6,10.4,12.9,3.2),
    seal('腰扣切面','belt',9,point,-2,-2,10.65,4.2,6.7,.8,4,.61),
    clasp('背扣外座',6,-12,26.1,31,15.3),clasp('背扣白瓷',4,2.8,20,23.5,3.3),
    clasp('背扣镶金',7,5.8,12.5,15.5,2.8),clasp('背扣青玉',8,8.55,7.3,9.4,2.8),
    seal('背扣切面','belt',9,back,-1.7,-2,11.1,2.4,4.2,.85,4,.6)
  ]
}
