// 在已投影的可见皮肤上取局部色阶。每阶输出一条可编辑的闭合曲线，投影深度不写入画稿。
import {curve} from './curves.mjs'

const coats=14
export const glaze={fill:'#ec797e','fill-opacity':'.0235','fill-rule':'evenodd'}
export const blankWash=()=>Array(coats).fill('')
export const washKeys=prefix=>Array.from({length:coats},(_,i)=>prefix+(i+1))
export function washSVG(paths,style=glaze){
  if(!paths?.some(Boolean))return ''
  const attrs=Object.entries(style).map(([key,value])=>key+'="'+value+'"').join(' ')
  return '<g '+attrs+'>'+paths.map(d=>d?'<path d="'+d+'"/>':'').join('')+'</g>'
}

// 光滑衰减至零，避免在外沿或最暗处产生硬边。
export function falloff(r){
  if(r>=1)return 0
  return (1-r)*(1-r)
}

// 从每条水平上升边出发，始终让高值区留在同一侧。只记录同一色阶已经经过的起点。
// 采样区四周留一圈零值，遮挡处与外轮廓一样能闭合。
export function contours(field,n,ox,oy,pitch,layers){
  const visited=new Uint16Array(field.length)
  for(let start=n+1;start<field.length-n-1;start++){
    const high=field[start+1]
    if(high<.5||high<=field[start])continue
    for(let j=Math.floor(field[start]+.5);j<coats&&j+.5<=high;j++){
      const bit=1<<j
      if(visited[start]&bit)continue
      const level=j+.5,pts=[]
      let i=start,edge=1,step=n
      do{
        if(edge===1)visited[i]|=bit
        const t=(level-field[i])/(field[i+edge]-field[i])
        const x=i%n,y=(i/n)|0
        if(Math.abs(edge)===1)pts.push([ox+pitch*(x+edge*t),oy+pitch*y])
        else pts.push([ox+pitch*x,oy+pitch*(y+edge/n*t)])
        const far=i+step+edge
        if(field[far]<level){
          i=far
          const next=-step
          step=edge;edge=next
        }else if(field[i+step]>=level){
          const next=step
          step=-edge;edge=next
        }else i+=step
      }while(i!==start||edge!==1)
      if(pts.length>=7)layers[j]+=curve(pts,true,1,pitch*.36)
    }
  }
}

// 等值线插值和抗锯齿会跨过一个取样格。指节紧贴掌面时，给遮挡边缘留出这一格。
function insideFinger({width,digit},i,step,id){
  const h=width*step
  for(let p=i-h;p<=i+h;p+=h){
    if(digit[p-step]!==id||digit[p]!==id||digit[p+step]!==id)return false
  }
  return true
}

// 原点和三个基向量随网格一起转动、镜像和缩放。把最前方的可见点还原到关节局部空间。
function dual(p,o){
  const x=p[0]-o[0],y=p[1]-o[1],z=p[2]-o[2],r=x*x+y*y+z*z
  return [x/r,y/r,z/r]
}
export function applyWash(layers,grid,frame,radius,spacing,shade){
  const {width,height,scale,depth,x0,y0,ink}=grid
  const [o,u,v,w]=frame.axes
  const X=dual(u,o),Y=dual(v,o),Z=dual(w,o)
  const stride=Math.max(1,Math.round(scale*spacing))
  const pitch=stride/scale
  const half=Math.ceil(radius/(pitch*Math.hypot(...X)))+1,n=2*half+1
  const left=frame.left??-Infinity
  const x=Math.round((o[0]-x0)*scale)-stride*half,y=Math.round((o[1]-y0)*scale)-stride*half
  const ox=x0+x/scale,oy=y0+y/scale
  const field=new Float32Array(n*n)
  for(let b=1;b<n-1;b++){
    const row=y+b*stride
    if(row<0||row>=height)continue
    const dy=oy+b*pitch-o[1]
    for(let a=1;a<n-1;a++){
      const col=x+a*stride
      if(col<0||col>=width||ox+a*pitch<left)continue
      const i=width*row+col,dz=depth[i]-o[2]
      if(!Number.isFinite(dz)||ink[i]!==grid.skin)continue
      if(frame.region&&!insideFinger(grid,i,stride,frame.region))continue
      const dx=ox+a*pitch-o[0]
      const h=dx*Y[0]+dy*Y[1]+dz*Y[2]
      if(Math.abs(h)>radius)continue
      const s=dx*X[0]+dy*X[1]+dz*X[2],z=dx*Z[0]+dy*Z[1]+dz*Z[2]
      if(s*s+h*h+z*z<radius*radius)field[b*n+a]=shade(s,h,z,frame)
    }
  }
  contours(field,n,ox,oy,pitch,layers)
}
