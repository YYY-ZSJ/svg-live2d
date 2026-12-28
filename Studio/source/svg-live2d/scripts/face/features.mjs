import {path,oval,group} from './drawing.mjs'

// s 为画面方向。每只眼在内眼角指向外眼角的坐标系中绘制。
export function eye(cfg,s,pose){
  const {colors:c,eyeWidth:w,eyeSpacing:gap,eyeY}=cfg
  const {turn,blink,gaze,nod}=pose
  const id=s<0?'eye_left':'eye_right',clip=id+'_aperture'
  const h=1-blink,y=6*blink,lid=y-24*h-7*blink,lower=y+20*h-7*blink
  const outer=y-3*h
  const arch=`M-23 ${y+2} Q-5 ${lid-4*h} 23 ${outer}`
  const shape=arch+`Q10 ${lower+3*h} -23 ${y+2}Z`
  const aperture=`<defs><clipPath id="${clip}">${path(shape,'white')}</clipPath></defs>`
  const iris=oval(0,1,14.7,16,c.ink)+oval(0,1,13.5,15,'url(#irisPaint)')+
    oval(0,0,5,7.4,c.ink)+oval(-4*s,-5,3.6,4.1,'#fff')+oval(6*s,7,1.65,1.8,'#fff7df')
  const sclera=path(shape,'#fffbf8')
  const globe=group(id+'_iris',iris,`translate(${s*gaze*5} ${nod*2.3})`)
  const opening=blink>=.999?'':aperture+sclera+`<g clip-path="url(#${clip})">${globe}</g>`
  const lash=path(arch+`q4 1 7 -2 q-1 3 -7 6 Q-5 ${lid+1} -23 ${y+2}Z`,c.ink)
  const upper=path(`M-14 ${y-13*h-6}Q-5 ${lid-1} 7 ${y-15*h-5}`,'none',c.blush,.78)
  const lowerLash=h>.6?path(`M13 ${y+8*h}q6 ${-1*h} 9 ${-6*h}l3 -1`,'none',c.ink,.85):''
  const brow=path('M-22 -25 Q-3 -34 17 -25 Q-4 -30 -22 -23Z',c.deep)
  const x=s*gap/2+turn*10
  return group(id,group(id+'_brow',brow,`translate(0 ${blink*2})`)+opening+upper+lash+lowerLash,
    `translate(${x} ${eyeY+nod*7}) scale(${s*w/48*(1-.15*s*turn)} ${w/48})`)
}
export function mouth(cfg,{turn,nod,open,round,smile}){
  const {chin,colors:c}=cfg,id='mouth_opening'
  const w=(13+3*smile)*(1-.53*round),h=open*(12+7*round)
  const corner=-3.1*smile,lip=`M${-w} ${corner} Q0 ${2*smile-h*.3} ${w} ${corner}`
  const shape=lip+`Q0 ${2*smile+h*1.7} ${-w} ${corner}Z`
  const fill=open<.02?path(lip,'none','#994f4b',1.4):
    `<defs><clipPath id="${id}">${path(shape,'white')}</clipPath></defs>`+
    path(shape,'#8c434a','#934344',1)+`<g clip-path="url(#${id})">`+
    oval(0,h*.85,w*.79,h*.55,'#fa9c92')+(open>.43?oval(0,-h*.34,w*.95,h*.32,'#fff5e8'):'')+'</g>'
  return group('mouth',fill,`translate(${17*turn} ${chin*.585+nod*7})`)
}
