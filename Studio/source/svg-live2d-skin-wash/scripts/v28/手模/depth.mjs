// 深度只用来求遮挡线。输出端只接收连通的轮廓，不显示采样格。
const minX=-184,minY=-184,maxX=184,maxY=184
export const armEnd=-118
export const armRadius=x=>17.1-.073*x
export const nailBit=8

export function depthSurface(scale=2){
  const width=Math.ceil((maxX-minX)*scale),height=Math.ceil((maxY-minY)*scale)
  const count=width*height
  const near=new Float32Array(count),owner=new Uint8Array(count),along=new Float32Array(count),across=new Float32Array(count),depth=new Float32Array(count)
  const digit=new Uint8Array(count)
  const x0=-minX*scale,y0=-minY*scale
  let left,top,right,bottom
  let rest,nails,points
  function triangle(i0,i1,i2,region){
    const a=points[i0],b=points[i1],c=points[i2]
    const ax=a[0]*scale+x0,ay=a[1]*scale+y0,bx=b[0]*scale+x0,by=b[1]*scale+y0,cx=c[0]*scale+x0,cy=c[1]*scale+y0
    const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay)
    if(det<1e-7)return
    const p=rest[i0],q=rest[i1],r=rest[i2]
    const nail0=nails[i0],nail1=nails[i1],nail2=nails[i2]
    const start=Math.ceil(Math.min(ax,bx,cx)),end=Math.floor(Math.max(ax,bx,cx))
    const from=Math.ceil(Math.min(ay,by,cy)),to=Math.floor(Math.max(ay,by,cy))
    const ux=(cy-ay)/det,uy=(ax-cx)/det,vx=(ay-by)/det,vy=(bx-ax)/det
    const az=a[2],bz=b[2]-az,cz=c[2]-az
    for(let y=from;y<=to;y++){
      let u=ux*(start-ax)+uy*(y-ay),v=vx*(start-ax)+vy*(y-ay)
      for(let i=y*width+start,last=y*width+end;i<=last;i++,u+=ux,v+=vx){
        if(u<-.00001||v<-.00001||u+v>1.00001)continue
        const z=az+bz*u+cz*v
        if(z<=near[i])continue
        const w=1-u-v
        near[i]=z;digit[i]=region
        along[i]=p[0]*w+q[0]*u+r[0]*v
        across[i]=p[1]*w+q[1]*u+r[1]*v
        depth[i]=p[2]*w+q[2]*u+r[2]*v
        owner[i]=nail0*w+nail1*u+nail2*v>0?1+nailBit:1
      }
    }
  }
  // 腕心就是局部零点。前臂和活动手掌在同一个深度面上求外轮廓，背折时前臂可以遮住手。
  function forearm(){
    const start=x0+armEnd*scale
    for(let x=start;x<=x0-37*scale;x++){
      const t=(x-x0)/scale,r=armRadius(t),d=.024*t
      const lo=Math.ceil(y0+(d-r)*scale),hi=Math.floor(y0+(d+r)*scale)
      for(let y=lo,i=lo*width+x;y<=hi;y++,i+=width){
        const h=(y-y0)/scale-d
        near[i]=Math.sqrt(Math.max(0,r*r-h*h))
        owner[i]=1;along[i]=t;across[i]=h;depth[i]=near[i]
      }
    }
    left=Math.min(left,start);top=Math.min(top,y0-30*scale);bottom=Math.max(bottom,y0+30*scale)
  }
  // 亚笔宽的细缝只画一根分指线，防止运动时双线与单线来回切换。
  const pen=Math.round(1.45*scale)
  function bridge(i,delta){
    const from=i-delta
    if(!owner[from])return
    let n=1
    while(n<=pen&&!owner[i+n*delta])n++
    if(n>pen)return
    const to=i+n*delta
    for(let s=0;s<n;s++){
      const j=2*s<n?from:to,k=i+s*delta
      owner[k]=1;near[k]=near[j];along[k]=along[j];across[k]=across[j];depth[k]=depth[j]
    }
  }
  function join(box){
    for(let y=box.y;y<=box.endY;y++){
      for(let i=width*y+box.x,end=width*y+box.endX;i<=end;i++){
        if(owner[i])continue
        bridge(i,1)
        if(!owner[i])bridge(i,width)
      }
    }
  }
  function paint(vertices,surface){
    points=vertices;rest=surface.rest;nails=surface.nails
    left=width;right=bottom=0;top=height
    near.fill(-1000);owner.fill(0);digit.fill(0)
    forearm()
    for(const p of points){
      const x=p[0]*scale+x0,y=p[1]*scale+y0
      left=Math.min(left,x);right=Math.max(right,x)
      top=Math.min(top,y);bottom=Math.max(bottom,y)
    }
    for(let j=0;j<surface.faces.length;j++){
      const f=surface.faces[j],region=surface.digits?.[j]??0
      triangle(f[0],f[1],f[2],region)
      triangle(f[2],f[3],f[0],region)
    }
    if(left<1||right>width-2||top<1||bottom>height-2)throw Error('手指超出投影范围')
    const box={x:Math.floor(left)-1,y:Math.floor(top)-1,endX:Math.ceil(right)+1,endY:Math.ceil(bottom)+1}
    join(box)
    return box
  }
  return {width,height,scale,x0,y0,near,owner,digit,along,across,depth,paint}
}
