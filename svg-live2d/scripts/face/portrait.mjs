import {group,path,oval} from './drawing.mjs'
import {eye,mouth} from './features.mjs'
import {backHair,fringe} from './locks.mjs'

export const neutral={turn:0,nod:0,gaze:0,blink:0,open:0,round:0,smile:.87,lag:0}
export const poses={
  '01_正面':{},'02_向左':{turn:-1,nod:.3,gaze:-.9,lag:.72},
  '03_向右':{turn:1,nod:-.48,gaze:.99,lag:-.72},
  '04_闭眼':{blink:1,open:.67},'05_圆口':{open:.88,round:.98,smile:0},
  '06_半眨':{blink:.52,gaze:-.65,nod:1,open:.3,smile:-.42}
}
function face(cfg,p){
  const {colors:c,chin}=cfg,x=p.turn*10,y=chin+4*p.nod
  const cheeks=group('cheeks',oval(-55,23,22,10,'url(#pink)')+oval(55,23,22,10,'url(#pink)'),`translate(${x} ${p.nod*6})`)
  const outline=path(`M-90 1 Q-94 -111 0 -115 Q95 -113 90 0
    C88 48 ${x+35} ${y-11} ${x+5} ${y-1} q-5 2 -10 0
    C${x-36} ${y-13} -89 48 -90 1Z`,c.skin,c.ink)
  const nose=group('nose',path('M1 -1 Q-2 0 0 2','none',c.blush,1.3)+oval(1,-2,1.8,1.3,'#fff3e3'),`translate(${18*p.turn} ${30+p.nod*9})`)
  return group('face',outline+cheeks+group('eyes',eye(cfg,-1,p)+eye(cfg,1,p),'scale('+198/cfg.faceWidth+' 1)')+nose+mouth(cfg,p))
}
function collar({colors:c}){
  const neck=path('M-25 48 L-26 105 Q-34 110 -55 115 L0 154 L55 115 Q30 110 26 105 L24 48Z',c.skin,c.ink)
  const coat=path('M-120 192 Q-113 134 -67 123 L-34 105 L0 132 L34 105 L70 123 Q119 136 127 192Z',c.coat,c.ink)
  const tab=path('M-28 95 L0 120 L29 95 L46 108 L31 141 L0 123 L-28 141 L-46 106Z','#fff7e6',c.ink)
  const clasp=path('M0 116 L12 129 L0 151 L-12 129Z',c.gem,c.ink)
  return group('collar',neck+coat+tab+clasp)
}
export function portrait(cfg,state={}){
  const p={...neutral,...state}
  for(const [k,v] of Object.entries(p)){
    const min=['turn','nod','smile','lag','gaze'].includes(k)?-1:0
    if(!Object.hasOwn(neutral,k)||!Number.isFinite(v)||v<min||v>1)throw Error('检查通道 '+k)
  }
  const c=cfg.colors
  const defs=`<defs><linearGradient id="irisPaint" x2="0" y2="1"><stop stop-color="${c.ink}"/><stop offset=".52" stop-color="${c.iris}"/><stop offset="1" stop-color="${c.gem}"/></linearGradient>
  <radialGradient id="pink"><stop stop-color="${c.blush}" stop-opacity=".44"/><stop offset="1" stop-color="${c.blush}" stop-opacity="0"/></radialGradient></defs>`
  const parts=backHair(cfg,p)+collar(cfg)+face(cfg,p)+fringe(cfg,p)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-177 -158 354 327" stroke-linecap="round" stroke-linejoin="round">${defs}${group('portrait',parts,'scale('+cfg.faceWidth/198+' 1)')}</svg>`
}
