// 从正、侧、背三张稿的同高点定出半边裙摆的三维下缘。表中依次为离中线距离、高度、前向深度。
// 经线始于腰封下沿，终点沿折边前进。折返时坐标回退，布面仍接在上一褶上。
import {mix,clamp} from '../手模/skeleton.mjs'
import {ease} from '../肢体/axes.mjs'
import {strip,seam,curve,pi,sideName,embroidery,blend,woven} from './surface.mjs'
import {section} from './form.mjs'

// 正面与侧面共用母版单位，第三列是前后深度。裙边从前向后翻成两道连续的弧。
const folds=[
  [126,883,32],[140,899,33],[135,911,37],[107,920,36],
  [85,933,27],[100,945,10],[160,962,-6],[212,977,-41],
  [225,992,-57],[207,1009,-72],[149,1031,-66],[113,1051,-63],
  [125,1066,-85],[224,1100,-124],[310,1143,-209],[335,1178,-256]
]
// 腰口沿躯干的真实截面起针。侧褶在髋部向外撑开，随着布长逐渐落回下缘。
function sweep({put,surface},k,a,hem,t,r,puff,under=0){
  const top=section(634,a,8)
  const y=mix(634,hem[1],t)
  const front=Math.cos(a)
  const turn=ease((hem[1]-1020)/140)
  const flare=t-turn*(.26*Math.sin(pi*t)**2+.105*Math.sin(pi*t)*ease((t-.37)/.42))
  const x=mix(top[0],hem[0],flare)+puff*Math.sin(pi*t)
  const z=mix(top[2],hem[2],t)+Math.min(1,440/(hem[1]-634))*Math.sin(pi*t)*front*29
  const drop=ease((y-741-30*ease(under/4)*ease((a-1.73)/.52))/154)
  const tail=put(k*(x+r*Math.sin(a)),y,z+r*front,r)
  return drop===1?tail:blend(surface(k*a,y,3.25+r-under),tail,drop)
}
// 长摆上沿与翻裙的第二道下缘逐点共用坐标。滚边从这一道接缝转向裙摆外侧。
export const outerWidth=32,hemCount=120
function rolled(put,k){
  const name=sideName(k)
  const edge=(u,t)=>{
    const hem=curve(folds,u)
    return sweep(put,k,.895+1.194*u,hem,t,0,6+5*u)
  }
  const levels=[...Array.from({length:30},(_,i)=>.91*i/29),.93,.95,.977,1]
  const panel=strip(name+'瀑布翻裙','frill',4,levels.length-1,hemCount,
    (u,t,j)=>edge(u,levels[j]),{reverse:k<0})
  woven(panel,hemCount,(i,j)=>i>=hemCount-outerWidth&&j===29?5:null)
  // 侧摆反面延续外层白布，只有翻入裙内的布面露出浅紫衬里。
  panel.backColors=panel.colors.map((_,i)=>i%hemCount>=hemCount-outerWidth?panel.color:11)
  return panel
}
function tail(sheet,k,fold){
  const name=sideName(k)
  const inner=[
    [113,1051,-63],[181,1098,-115],[237,1149,-190],[248,1208,-232],
    [223,1275,-230],[186,1328,-208],[178,1375,-195],[196,1487,-166]
  ]
  const outer=[
    [335,1178,-256],[318,1219,-277],[296,1252,-289],[284,1297,-286],
    [269,1337,-258],[249,1381,-224],[226,1429,-195],[196,1487,-166]
  ]
  const edge=fold.vertices.slice(-1-outerWidth)
  function pos(u,t,d=0){
    if(t===0)return edge[Math.round(u*outerWidth)]
    const raw=blend(curve(inner,t),curve(outer,t),u)
    const top=blend(inner[0],outer[0],u)
    const border=curve(folds,1-(1-u)*outerWidth/hemCount)
    const [x,y,z]=raw.map((v,i)=>v+(border[i]-top[i])*(1-ease(t/.37)))
    const wave=Math.sin(pi*u)*Math.sin(pi*t)
    return sheet.put(k*(x+wave*12+.68*d),y,z+21*wave+.77*d,d)
  }
  const wing=strip(name+'星纹长摆','train',fold.color,42,outerWidth,(u,t)=>pos(u,t*.999),{reverse:k<0})
  seam(fold,wing,outerWidth)
  woven(wing,outerWidth,(i,j)=>i<2||i>outerWidth-3?5:null)
  const point=(x,y,d)=>pos(.5+.321*x+.193*y,.744+.089*y-.052*x,d)
  return [wing,embroidery(name+'尾摆星','train',7,(x,y)=>point(x,y,2.1),.323),
    embroidery(name+'尾星白芯','train',4,(x,y)=>point(x*.224,y*.24,3.5),.6)]
}

function lining(sheet,k){
  const edge=[[108,940,-12],[102,989,-41],[108,1057,-89],[148,1119,-132],
    [164,1155,-140],[138,1192,-143],[117,1232,-140],[108,1280,-98],[85,1324,-88]]
  return strip(sideName(k)+'内裙折返','frill',11,34,36,(u,t)=>{
    const a=1.4+u*1.065
    return sweep(sheet,k,a,curve(edge,u),t,0,-1+9*u,5.15)
  },{reverse:k<0})
}
export function waterfall(sheet,k){
  const fold=rolled(sheet,k)
  return [fold,lining(sheet,k),...tail(sheet,k,fold)]
}

// 后腰短披帛与内长幅共用背面曲率。侧看时短幅贴在长幅上，下端微微翘起。
function rear({put,surface},s,y,d=0){
  const a=s*(.99+.18*ease((y-875)/175)),h=y-634
  const top=section(634,pi+a,8)
  const flare=h*.222+25*Math.sin(pi*clamp(h/683))-23*ease((h-530)/121)
  const reach=54+h*(.34-.00016*h)-112*ease((h-487)/325)
  const x=top[0]-flare*Math.sin(a)
  const depth=-reach*(1-.253*s*s)
  const panel=put(x,y,depth-d,d)
  const hip=surface(pi+a,y,1.2+d)
  return blend(hip,panel,ease((h-100)/152))
}
function lower(put){
  const long=(s,t,d=0)=>rear(put,s,mix(634,1449-173*Math.abs(s)**.82,t),d)
  const pieces=[
    {...strip('后裙长幅','mantle',10,36,72,(u,t)=>long(2*u-1,t)),blankBack:11},
    strip('长幅金缘','mantle',5,2,72,(u,t)=>long(2*u-1,.946+t*.009,1.6))
  ]
  for(const k of [-1,1]){
    const star=(x,y)=>long(k*(.61+.103*x),.947+.044*y,3.2)
    pieces.push(strip(sideName(k)+'后裙折边','mantle',4,32,1,
      (u,t)=>long(k*(.245+.007*u),t,1.55),{reverse:k>0}),
      embroidery(sideName(k)+'背裙星','mantle',6,star,.35))
  }
  return pieces
}
function tabard(put){
  function back(s,t,d=0){
    const f=Math.abs(s)
    const y=mix(634,1178-145*f**.96,t)
    return rear(put,s*(.33+.127*t),y,4+4*t*t+d)
  }
  const star=(x,y,r)=>back(x*.706,(360+y*87)/(544-145*Math.abs(x*.706)**.96),r)
  const items=[
    {...strip('背幅短披帛','mantle',4,36,48,(u,t)=>back(2*u-1,t)),blankBack:11},
    strip('背幅人字金缘','mantle',6,2,48,(u,t)=>back(2*u-1,.943+.017*t,2)),
    strip('背幅中线','mantle',5,20,2,(u,t)=>back((u-.5)*.036,t*.49,1.9)),
    embroidery('背幅主星','mantle',7,(x,y)=>star(x,y,2.4),.3),
    embroidery('背幅内星','mantle',4,(x,y)=>star(.244*x,.26*y,4),.6)
  ]
  return items
}
export function backPanels(put){
  return [...lower(put),...tabard(put)]
}
