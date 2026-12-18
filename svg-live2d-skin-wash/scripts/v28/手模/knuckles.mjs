import {add,cross,norm,clamp} from './skeleton.mjs'
import {applyWash,blankWash,falloff} from './wash.mjs'

// 在静止手模上划定各指允许着色的部分。掌骨至第一指节的近半段永久留白。
// 指节折回掌面时，仍以真正可见面的归属为准。
export function fingerRegions({joints},{rest,faces}){
  const rays=joints.map((chain,digit)=>{
    const [base,target]=chain.slice(digit?0:1)
    const dir=norm(add(target,base,-1))
    return {base,dir,limit:Math.hypot(...add(target,base,-1))*.48,chain}
  })
  const labels=new Uint8Array(faces.length)
  for(let j=0;j<faces.length;j++){
    const face=faces[j]
    const center=face.reduce((p,i)=>add(p,rest[i],1/face.length),[0,0,0])
    let closest=Infinity,region=0
    for(const [k,{base,dir,limit,chain}] of rays.entries()){
      const d=add(center,base,-1)
      const reach=d[0]*dir[0]+d[1]*dir[1]+d[2]*dir[2]
      if(reach<limit)continue
      for(let i=k?1:2;i<3;i++){
        const dist=Math.hypot(...add(center,chain[i],-1))
        if(dist<closest&&dist<(k?17:18)){
          closest=dist;region=k+1
        }
      }
    }
    labels[j]=region
  }
  return labels
}

// 顺着实际指骨建立局部坐标。Y 沿手指，Z 朝甲面。不包含指根。拇指只取 IP，其余只取 PIP、DIP。
export function knuckles({bones,project},place=p=>p){
  const frames=[]
  for(const [digit,{joints,axes,nails}] of bones.entries()){
    const first=digit===0?2:1
    for(let i=first;i<3;i++){
      const prev=axes[i-1],a=axes[i],o=joints[i]
      const y=norm(add(prev,a)),x=norm(cross(y,nails[i])),z=cross(x,y)
      const bend=clamp(Math.hypot(...add(prev,a,-1))/1.4)
      const frame=[o,add(o,x),add(o,y),add(o,z)].map(p=>place(project(p)))
      frames.push({axes:frame,region:digit+1,bend,distal:i===2&&digit!==0,thumb:digit===0,little:digit===4})
    }
  }
  return frames
}

// 屈指时手背横向隆起，指腹只在折入处留一点暖色。指尖、指甲和指缝不着色。
function pigment(x,y,z,{bend,distal,thumb,little}){
  const width=(thumb?1.18:little?0.88:1)*(distal?0.91:1)
  const h=y/width,u=x/width,v=z/width
  const exposed=clamp((11.8-Math.hypot(u,v))/4.2)
  const ridge=clamp(.5+v/11)
  const flush=falloff((h/8.5)**2+(u/11)**2)
  const crease=falloff(((h-.85-.024*u*u)/(2.2+ridge*1.5))**2+(u/8.7)**2)
  return exposed*(distal?0.69:1)*(flush*(3.7+1.3*bend+ridge)+crease*(2.8+1.6*bend))
}
export function fingerWash(grid,frames,paths=blankWash()){
  for(const frame of frames)applyWash(paths,grid,frame,frame.thumb?18:15,.58,pigment)
  return paths
}

export {pigment}
