import {path,group} from './drawing.mjs'

export function backHair(cfg,{turn,lag}){
  const {colors:c,sideLength:length}=cfg
  const base=path('M-104 26 C-117 -59 -91 -138 -13 -139 C76 -149 121 -85 108 18 Q99 98 116 108 Q55 121 0 106 Q-50 122 -106 109 Q-96 85 -104 26Z',c.deep,c.ink)
  function side(s){
    const bend=s*lag*19+(s>0?3:0),tip=128*length
    const outer=path(`M54 -90 Q114 -72 110 4 C115 63 ${139+bend} ${tip-48} ${121+bend} ${tip}
      Q${119+bend} ${tip-20} ${105+bend} ${tip-22}
      Q${110+bend} ${tip-9} ${94+bend} ${tip+6}
      C${99+bend} ${tip-31} 44 107 49 39 Z`,c.hair,c.ink)
    const shadow=path(`M62 -40 Q122 -1 ${97+bend} ${tip-4} C${88+bend} ${tip-41} 35 97 62 -40Z`,c.deep)
    return group('tail_'+(s<0?'l':'r'),outer+shadow,`scale(${s} 1)`)
  }
  return group('back_hair',base+side(-1)+side(1),`translate(${-4*turn} 0)`)
}
function temple(cfg,s,{turn,lag}){
  const {colors:c,sideLength}=cfg
  const bend=s*(13*lag+7*turn),tip=(s<0?91:106)*sideLength
  const hair=path(`M50 -86 Q96 -80 99 -21 Q101 7 109 29 Q103 26 99 20
    C96 53 ${72+bend} ${tip-26} ${86+bend} ${tip}
    Q${69+bend} ${tip-9} 75 33 Q70 6 80 -31Z`,c.hair,c.ink,1.35)
  const streak=path('M93 -12 Q89 18 81 40 Q82 10 93 -12',c.light)
  return group('temple_'+(s<0?'l':'r'),hair+streak,`scale(${s} 1)`)
}
export function fringe(cfg,pose){
  const {colors:c,bangLength:h}=cfg
  const {turn,nod,lag}=pose
  const u=turn*9+12*lag,t=92*(h-1)+nod*3
  const top=path(`M-101 -5 C-115 -60 -77 -137 -14 -134 C54 -147 108 -86 101 -11
    Q78 -30 59 -64 Q76 -45 71 -20 Q39 -30 ${24+u} ${-74+t}
    Q${35+u} ${-24+t} ${-7+u} ${-8+t} Q${5+u} ${-24+t} ${3+u} ${-42+t}
    Q${-9+u} ${-20+t} ${-39+u} ${-17+t} Q${-24+u} ${-30+t} -22 -52
    Q-41 -19 -72 -18 Q-65 -27 -61 -43 Q-81 -16 -101 -5Z`,c.hair,c.ink)
  const part=path(`M-8 -120 C-48 -110 -73 -78 -78 -43 C-63 -85 -42 -110 -8 -120
    M-9 -98 Q-8 -54 ${-31+u} ${-31+t} Q-7 -48 -9 -98
    M5 -118 C32 -121 59 -105 75 -72 Q42 -115 5 -118`,c.deep)
  const shine=path(`M-75 -67 Q-55 -86 -35 -85 L-41 -78 L-18 -82 Q-56 -65 -75 -67
    M27 -88 Q43 -91 61 -76 Q45 -81 28 -79Z`,c.light)
  const pin=group('pin',path('M68 -49 L73 -64 L78 -52 L91 -50 L80 -44 L77 -31 L70 -42 L58 -43 Z',c.gem,c.ink)+
    path('M70 -47 L74 -54 L76 -47 L73 -42Z','#fff6da'))
  return group('front_hair',temple(cfg,-1,pose)+temple(cfg,1,pose)+top+part+shine+pin,`translate(${4*turn} ${nod*2})`)
}
