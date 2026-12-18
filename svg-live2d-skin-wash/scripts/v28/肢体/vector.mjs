// 视线深度用于裁掉被挡住的面。保留外缘、色块及遮挡线，交给同一支手模曲线笔。
import {jointInk} from './joint-ink.mjs'
import {graph} from '../手模/outline.mjs'
import {visibleInk} from '../手模/brush.mjs'
import {curve} from '../手模/curves.mjs'

// 大段肢体与指趾都使用肤色。分开识别，避免把圆面的切线误判成指缝。
const limb=255
function trace({width,height,ink,depth,scale,x0,y0,left,right,fine},inside,contrast,radius){
  const edge=graph(),crease=graph(),overlap=graph(),groups=[]
  function boundary(i,j,k){
    if(ink[i]===limb&&ink[j]===limb){
      if(inside&&Math.abs(depth[i]-depth[j])>24)overlap.edge(i,k)
      return
    }
    const a=ink[i]===limb?1:ink[i],b=ink[j]===limb?1:ink[j]
    if(a===b){
      if(a&&inside&&Math.abs(depth[i]-depth[j])>contrast)crease.edge(i,k)
      return
    }
    if(!a||!b)edge.edge(i,k)
    if(a>1)(groups[a]??=graph()).edge(i,k)
    if(b>1)(groups[b]??=graph()).edge(i,k)
  }
  for(let y=1;y<height;y++)for(let i=width*y+Math.min(left[y],left[y-1]),end=width*y+1+Math.max(right[y],right[y-1]);i<=end;i++){
    if(!(ink[i]|ink[i-1]|ink[i-width]))continue
    boundary(i,i-1,i+width)
    boundary(i,i-width,i+1)
  }
  const point=i=>[(i%width-.5)/scale+x0,((i/width|0)-.5)/scale+y0]
  const touches=i=>!(ink[i]&&ink[i-1]&&ink[i-width]&&ink[i-width-1])
  function path(lines,threshold,r,tol){
    let d=''
    lines.lines((ids,loop)=>{
      if(ids.length<threshold*scale)return
      // 屈曲时仅留下真正接入轮廓的前后遮挡，不画悬在皮肤中间的短线。
      if(lines===overlap&&!ids.some(touches))return
      if(lines===edge&&loop){
        // 几根手指贴紧时，极小的透气孔不应被整圈外轮廓线涂成黑点。
        let area=0
        for(let i=0,j=ids.length-1;i<ids.length;j=i++)
          area+=(ids[j]%width)*(ids[i]/width|0)-(ids[i]%width)*(ids[j]/width|0)
        if(Math.abs(area)<17*scale*scale)return
      }
      d+=curve(ids.map(point),loop,Math.round(r*scale),tol)
    })
    return d
  }
  return {edge:path(edge,6,radius,.25),crease:path(crease,8,1.4,.25)+path(overlap,15,2.7,.29),
    colors:groups.map((g,i)=>fine?.[i]?path(g,.55,.26,.074):path(g,4,.95,.23))}
}

export function bounds(parts,scale){
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
  for(const part of parts)for(const [x,y] of part.vertices){
    x0=Math.min(x0,x);x1=Math.max(x1,x)
    y0=Math.min(y0,y);y1=Math.max(y1,y)
  }
  x0=Math.floor(x0)-3;y0=Math.floor(y0)-3
  const width=Math.ceil((x1-x0+4)*scale),height=Math.ceil((y1-y0+4)*scale)
  const n=width*height
  return {width,height,x0,y0,n}
}

export function fill(grid,parts,shaft){
  const {width:w,depth,ink,scale,x0,y0}=grid
  const {digit,tint}=grid
  function triangle(a,b,c,slot,closed,inner,region){
    const det=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
    if(Math.abs(det)<1e-8||closed&&det<0)return
    if(det<0&&inner)slot=inner===true?1:inner
    let tmp
    if(a[1]>b[1]){tmp=a;a=b;b=tmp}
    if(a[1]>c[1]){tmp=a;a=c;c=tmp}
    if(b[1]>c[1]){tmp=b;b=c;c=tmp}
    const ay=(a[1]-y0)*scale,by=(b[1]-y0)*scale,cy=(c[1]-y0)*scale
    const top=Math.ceil(ay),bottom=Math.floor(cy)
    if(bottom<top)return
    const ax=(a[0]-x0)*scale,bx=(b[0]-x0)*scale,cx=(c[0]-x0)*scale
    const az=a[2],bz=b[2],cz=c[2]
    const ux=(cx-ax)/(cy-ay),uz=(cz-az)/(cy-ay)
    const vx=(bx-ax)/(by-ay),wx=(cx-bx)/(cy-by)
    const span=bx-ax-ux*(by-ay)
    const step=(bz-az-uz*(by-ay))/span
    const value=a[3]??0
    const slope=tint?((c[3]??0)-value)/(cy-ay):0
    const along=tint?((b[3]??0)-value-slope*(by-ay))/span:0
    for(let y=top;y<=bottom;y++){
      const u=ax+(y-ay)*ux,v=y<by||cy===by?ax+(y-ay)*vx:bx+(y-by)*wx
      const from=Math.ceil(Math.min(u,v)-.00001),to=Math.floor(Math.max(u,v)+.00001)
      if(from>to)continue
      grid.left[y]=Math.min(grid.left[y],from);grid.right[y]=Math.max(grid.right[y],to)
      let z=az+(y-ay)*uz+(from-u)*step
      for(let i=y*w+from,end=y*w+to;i<=end;i++,z+=step){
        if(z>depth[i]){ink[i]=slot;depth[i]=z;if(digit)digit[i]=region
          if(tint)tint[i]=value+(y-ay)*slope+(i-y*w-u)*along
        }
      }
    }
  }
  let faceId=0
  for(const part of parts){
    const {faces,colors,color=part===shaft?limb:1,closed=false,blankBack=false}=part
    const vertices=tint&&part.tint?part.vertices.map(([x,y,z],i)=>[x,y,z,part.tint[i]]):part.vertices
    for(let i=0;i<faces.length;i++){
      const f=faces[i],back=part.backColors?.[i]??blankBack
      for(let j=2;j<f.length;j++)triangle(vertices[f[0]],vertices[f[j-1]],vertices[f[j]],grid.triangles?++faceId:colors?.[i]??color,closed,back,part.digits?.[i]??0)
    }
  }
}

function palmInk(parts,{scale,x0,y0,width,depth,ink}){
  const seen=([x,y,z])=>{
    const i=Math.round((y-y0)*scale)*width+Math.round((x-x0)*scale)
    const border=Math.max(1,Math.round(scale*1.3))
    return ink[i]&&ink[i-border]&&ink[i+border]&&ink[i-width*border]&&ink[i+width*border]
      &&Math.abs(depth[i]-z)<1.35
  }
  return parts.map(m=>m.marks?visibleInk(m.marks,seen):'').join('')
}

export function vectorize(scale=1.5){
  let ink,depth,labels,tint
  return (parts,{inside=true,contrast=10,radius=1.6,joined=false,washOnly=false,surfaceInk,fine}={})=>{
    const {width,height,x0,y0,n}=bounds(parts,scale)
    if(!ink||ink.length<n){
      const slots=Math.ceil(n/65536)*65536
      ink=new Uint8Array(slots);depth=new Float32Array(slots)
    }
    ink.fill(0,0,n);depth.fill(-Infinity,0,n)
    const left=new Int32Array(height).fill(width),right=new Int32Array(height).fill(-1)
    const grid={ink,depth,width,height,x0,y0,scale,left,right,fine}
    if(parts.some(m=>m.digits)){
      if(!labels||labels.length<n)labels=new Uint8Array(ink.length)
      grid.digit=labels
    }
    if(surfaceInk&&parts.some(m=>m.tint)){
      if(!tint||tint.length<n)tint=new Float32Array(ink.length)
      grid.tint=tint
    }
    const shaft=joined?parts[0]:null
    fill(grid,parts,shaft)
    const wash=jointInk(parts,grid,shaft)
    if(washOnly)return {wash}
    const palm=parts.some(p=>p.marks)?palmInk(parts,grid):''
    const material=grid.tint?surfaceInk(grid,parts):null
    return {...trace(grid,inside,contrast,radius),palm,wash,material}
  }
}
