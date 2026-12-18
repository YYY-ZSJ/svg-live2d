// 靴子使用鞋楦、筒口、鞋底和鞋跟的独立数据。坐标原点是踝点，Z 朝鞋尖。
import {clamp,mix,rad} from '../手模/skeleton.mjs'

export const materials={
  upper:1,edge:2,vamp:3,cap:4,sole:5,border:6,crest:7,star:8,stone:9,glint:10,heel:11,pad:12
}
const M=materials
const soleCurve=[[-75,54],[-50,54],[-24,60],[0,73],[30,96],[51,109],[68,112],[101,113],[122,113],[139,113]]
const widthCurve=[[0,0],[.025,17],[.08,25],[.16,30],[.27,31],[.39,31.3],[.49,34.7],[.60,38],[.70,41],[.8,40.5],[.88,37],[.94,29],[.98,18],[1,0]]
const n=56
const circle=Array.from({length:n},(_,i)=>{
  const a=2*Math.PI*i/n
  return [Math.sin(a),Math.cos(a)]
})
function value(curve,t){
  const j=curve.findIndex(c=>c[0]>=t)
  if(j<0)return curve.at(-1)[1]
  if(!j)return curve[0][1]
  const [x0,y0]=curve[j-1],[x1,y1]=curve[j]
  return mix(y0,y1,(t-x0)/(x1-x0))
}
const base=z=>value(soleCurve,z)
function hoop(y,w,back,front,lip=0){
  return circle.map(([s,c])=>[w*s,y+lip*c,mix(back,front,(1+c)/2)])
}

// 每圈按鞋底的起伏给出高度，并在足弓处收腰。脚模完全不参与靴子表面的生成。
function last(h,back,front,width,factor=0){
  return circle.map(([s,c])=>{
    const u=(1+c)*.5,z=mix(back,front,u)
    const footWidth=value(widthCurve,u)*Math.sign(s)
    const x=mix(width*s,footWidth*width/41,factor)
    return [x-factor*.012*z,base(z)+h,z]
  })
}
function strips(name,rows,types,seal=false){
  const vertices=rows.flat(),faces=[],colors=[]
  for(let i=1;i<rows.length;i++)for(let j=0;j<n;j++){
    const a=(i-1)*n+j,b=(i-1)*n+(j+1)%n
    faces.push([a,b,b+n,a+n]);colors.push(types[i-1])
  }
  if(seal){
    const bottom=vertices.length-n
    for(const start of [0,bottom]){
      const row=Array.from({length:n},(_,j)=>start+j)
      // 横跨鞋底的平行条带。沿弯曲鞋楦封口时不使用跨过足弓的单个平面。
      for(let j=0;j<n/2;j++){
        const poly=[row[j],row[(n-j)%n],row[n-j-1],row[j+1]]
        faces.push([...new Set(start?poly.reverse():poly)])
        colors.push(start?types.at(-1):types[0])
      }
    }
  }
  return {name,vertices,faces,colors,closed:seal}
}

function ankleStripe(rows){
  const row=offset=>circle.map(([s,c],j)=>{
    const y=offset+(c>0?-6+32*Math.abs(s)**1.48:26-12*c*c)
    const i=rows.findIndex(r=>r[j][1]>=y)
    const a=rows[i-1][j],b=rows[i][j],t=(y-a[1])/(b[1]-a[1])
    return [mix(a[0],b[0],t)+1.14*s,y,mix(a[2],b[2],t)+1.14*c]
  })
  return strips('靴面金边',[row(0),row(4.4),row(9)],[M.vamp,M.vamp])
}
function outer(){
  const collar=hoop(-113,40,-51,38,8)
  const gold=hoop(-96,37,-48,37,7)
  const instep=last(-90,-43,54,28.5)
  const arch=instep.map(([x,y,z],j)=>[x,y-7*Math.cos(2*Math.PI*j/n),z])
  const topline=arch.map(([x,y,z])=>[x,y+8,z])
  const cap=last(-27,-64,125,41,.94).map(([x,y,z],j)=>{
    const a=2*Math.PI*j/n,c=Math.cos(a)
    return [x,y+(c>0?Math.min(8,13*Math.abs(Math.sin(2*a)))-Math.max(0,1-2.8*Math.abs(Math.sin(a)))*3:0),z]
  })
  const rows=[
    collar,gold,hoop(-89,35,-46,36,6),hoop(-76,31.5,-44,35,4),
    hoop(-67,30.3,-43,42,1),last(-111,-42,49,29.5),
    last(-103,-42,51,29.5),arch,topline,last(-72,-46,58,30),
    last(-59,-50,67,32),last(-50,-55,74,33.5),last(-42,-59,82,35.5,.15),
    last(-35,-62,92,37,.32),last(-31,-63,105,39,.54),
    last(-29,-64,117,40,.84),cap,last(-15,-64,131,41.6,1),
    last(-7,-63,133,41,1),last(0,-62,132,40,1)
  ]
  const colors=rows.slice(1).map((_,i)=>i===1?M.edge:M.upper)
  const shell=strips('鞋面与靴筒',rows,colors)
  shell.blankBack=true
  // 以鞋头的实际深度限定金色包头，后侧留白。
  for(let i=0;i<shell.faces.length;i++){
    if(i<16*n)continue
    const [a,b]=shell.faces[i]
    if((shell.vertices[a][2]+shell.vertices[b][2])/2>54)shell.colors[i]=M.cap
  }
  const rim=strips('靴口包边',[
    hoop(-108,37.3,-48.2,35,8),hoop(-113,37.5,-48.5,35.5,8),collar
  ],[M.edge,M.edge])
  return [shell,rim,ankleStripe(rows)]
}

function outsole(){
  const rows=[last(-.8,-63,133,40.5,1),last(3,-64,134,41,1),
    last(9,-63,134,40.8,1),last(12,-62,132.5,39.5,1)]
  const sole=strips('外底',rows,[M.sole,M.sole,M.pad],true)
  const heel=strips('鞋跟',[
    hoop(64,27,-59,-11,0),hoop(73,24,-58,-12,0),hoop(88,18.5,-56,-17,0),
    hoop(110,14,-54,-21,0),hoop(121,14,-54,-21,0),hoop(125,14,-54,-21,0)
  ],[M.sole,M.heel,M.heel,M.heel,M.pad],true)
  return [sole,heel]
}

function jewel(name,color,shape,offset){
  const project=([x,h])=>{
    const r=clamp((h+36)/77)
    return [x,h-77,37+offset+5*r*r-.012*x*x]
  }
  const midpoint=shape.reduce((p,v)=>p.map((n,i)=>n+v[i]/shape.length),[0,0])
  const vertices=[project(midpoint),...shape.map(project)]
  const faces=shape.map((_,i)=>[0,i+1,(i+1)%shape.length+1])
  return {name,vertices,faces,colors:faces.map(()=>color)}
}
function badge(){
  const rim=[[0,-36],[12,-23],[26,-2],[23,4],[17,7],[17,15],[9,20],[0,36],
    [-9,20],[-17,15],[-17,7],[-23,4],[-26,-2],[-12,-23]]
  return [
    jewel('靴饰底座',M.crest,rim,4),
    jewel('四芒星',M.star,[[0,-25],[6,-8],[19,0],[6,7],[0,23],[-6,7],[-19,0],[-6,-8]],5.5),
    jewel('靴面宝石',M.stone,[[0,-11],[9,0],[0,11],[-9,0]],7.3),
    jewel('宝石亮面',M.glint,[[0,-9],[1,-1],[-1,3],[-7,0]],8.5)
  ]
}

export function makeBoot(){
  return [...outer(),...outsole(),...badge()]
}