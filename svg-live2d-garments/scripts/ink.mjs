import {cols,degrees,rows} from './cloth.mjs'
import {cuffSteps} from './sleeve-rim.mjs'
const number=n=>String(+n.toFixed(5))
const point=([x,y])=>number(x)+' '+number(y)
const curve=pts=>'M'+pts.map(point).join('L')
function path(pts,fill,stroke='none',open=false){
  return '<path fill="'+fill+'" stroke="'+stroke+'" d="'+curve(pts)+(open?'':'Z')+'"/>'
}
const line=(pts,stroke)=>path(pts,'none',stroke,true)
const band=(a,b,color)=>path([...a,...b.toReversed()],color)
const col=(m,i)=>m.map(r=>r[i])
const layer=(key,s)=>'<g id="'+key+'">'+s+'</g>'
function diagram(id,box,width,content){
  return '<svg xmlns="http://www.w3.org/2000/svg" id="'+id+'" viewBox="'+box.map(number).join(' ')+
    '" stroke-width="'+number(width)+'" stroke-linejoin="round" stroke-linecap="round">'+content+'</svg>'
}

export function sleeveSvg({sleeve:s,colors:c},{cloth:m},lift){
  const n=cuffSteps/2,r=s.rootRadius,R=s.openingRadius,L=s.length
  const rim=m.at(-1),near=ring=>ring.slice(0,n+1)
  const back=layer('inside',path(rim,c.lining,c.edge))
  const post=layer('arm',path([[-r*.66,-r*.62],[0,-r*.75],[r*.66,-r*.62],[r*.53,L*.59],[r*.44,L*1.22],[0,L*1.24],[-r*.44,L*1.22],[-r*.53,L*.59]],c.body,c.edge))
  const outline=[...col(m,0),...near(rim).slice(1,-1),...col(m,n).reverse()]
  let front=path(outline,c.cloth,c.edge)
  for(const i of [6,16,29])front+=line(col(m,i).slice(2,-4),c.thread)
  for(const j of [5,13,21]){
    const p=near(m[j])
    front+='<g opacity="'+number(.09+.45*lift)+'">'+line(p.slice(1,26),c.thread)+'</g>'
  }
  const strip=band(near(m[rows-1]),near(m[rows-3]),c.trim)+
    band(near(m[1]),near(m[3]),c.trim)+line(near(m[rows-4]),c.trim)
  const angle=degrees(lift)
  const content='<g transform="rotate(-'+number(angle)+')">'+back+post+layer('outer',front)+layer('piping',strip)+'</g>'
  // 姿态切换只移动取景中心，不按包围盒逐帧缩放。
  const size=Math.max(L*1.75,L+R*1.53)
  const dx=L*.48*Math.sin(angle*Math.PI/180),dy=L*.48*Math.cos(angle*Math.PI/180)
  return diagram('sleeve',[dx-size/2,dy-size/2,size,size],r*.031,content)
}

function panel(m,fill,c){
  return path([...col(m,0),...m.at(-1).slice(1,-1),...col(m,cols).reverse()],fill,c.edge)
}
function guides(skirt,c,bend){
  const {waistHalf:w,frontLength:f,backLength:b}=skirt
  return [-1,1].map(side=>{
    const start=.45*w*side,knee=start*(1+bend*1.08),r=.36*w
    const y=Math.max(f*.9,b*.7)-w*.18*bend,end=Math.max(y+w*.7,b*1.03)
    return path([[start-r,f*.23],[start+r,f*.23],[knee+r*.7,y],[knee+r*.6,end],
      [knee-r*.6,end],[knee-r*.7,y]],c.body,c.edge)
  }).join('')
}
export function skirtSvg({skirt:s,colors:c},{front:m,back},bend){
  const {waistHalf:w,hemHalf:h,frontLength:f,backLength:b,pleats}=s
  const lower=layer('train',panel(back,c.lining,c)+band(back.at(-1),back.at(-2),c.thread))
  const legs=layer('legs',guides(s,c,bend))
  let front=panel(m,c.cloth,c)
  for(let i=1;i<pleats;i++){
    const a=Math.round(cols*i/pleats)
    front+=line(col(m,a).slice(2,-4),c.thread)
  }
  const border=band(m.at(-2),m.at(-3),c.trim)+line(m.at(-4),c.trim)
  const u=m[0][0],v=m[0][cols]
  const belt=path([[u[0],-w*.09],[v[0],-w*.09],m[1][cols],m[1][0]],c.trim,c.edge)
  const jewel=path([[0,-.14*w],[w*.13,0],[0,.14*w],[-w*.13,0]],c.cloth,c.edge)
  const size=Math.max(h*2.56,b*1.21,f*.9+w*.7)+w*.26
  return diagram('skirt',[-size/2,(Math.max(b,f*.9+w*.7)-size)/2-w*.02,size,size],w*.015,
    lower+legs+layer('apron',front)+layer('gold',border+belt+jewel))
}
