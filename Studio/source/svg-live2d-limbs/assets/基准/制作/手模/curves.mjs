// 将有序边界转成二次贝塞尔曲线。所有距离以原稿单位计，缩放预览时尖端不改变。
const round=v=>Math.round(v*20)/20
export const point=([x,y])=>round(x)+' '+round(y)
const midpoint=([x,y],[u,v])=>[(x+u)*.5,(y+v)*.5]
function smooth(pts,loop,r,wrist){
  const n=pts.length
  return pts.map(([x,y],i)=>{
    const extra=wrist?Math.max(0,1-Math.abs(Math.sqrt(x*x+y*y)-23)/18):0
    const half=r+Math.round(extra*r*4.7)
    const b=loop?r:Math.min(half,i,n-1-i)
    for(let j=1;j<=b;j++){
      const u=pts[(i+n-j)%n],v=pts[(i+j)%n]
      x+=u[0]+v[0];y+=u[1]+v[1]
    }
    return [x/(2*b+1),y/(2*b+1)]
  })
}

// 直段少用节点，保持弯折处的轮廓。闭合时以半程为界各拟合一次。
function simplify(pts,out,a,b,tolerance){
  const [x,y]=pts[a],[u,v]=pts[b],dx=u-x,dy=v-y
  const den=dx*dx+dy*dy||1
  let k=0,worst=tolerance*tolerance
  for(let i=a+1;i<b;i++){
    const h=pts[i][0]-x,l=pts[i][1]-y
    const t=Math.max(0,Math.min(1,(h*dx+l*dy)/den))
    const dist=(h-t*dx)**2+(l-t*dy)**2
    if(dist>worst){worst=dist;k=i}
  }
  if(!k){out.push(pts[b]);return}
  simplify(pts,out,a,k,tolerance)
  simplify(pts,out,k,b,tolerance)
}

export function curve(points,loop,r,tolerance=.23,wrist=false){
  const pts=smooth(points,loop,r,wrist),p=[pts[0]]
  if(loop)pts.push(pts[0])
  const end=pts.length-1,mid=end>>1
  simplify(pts,p,0,mid,tolerance)
  simplify(pts,p,mid,end,tolerance)
  if(p.length<3)return ''
  const start=loop?midpoint(p.at(-2),p[0]):p[0]
  let d='M'+point(start)+'Q'
  for(let i=loop?0:1;i<p.length-1;i++){
    const to=!loop&&i===p.length-2?p.at(-1):midpoint(p[i],p[i+1])
    d+=point(p[i])+' '+point(to)+' '
  }
  return d.trim()+(loop?'Z':'')
}
