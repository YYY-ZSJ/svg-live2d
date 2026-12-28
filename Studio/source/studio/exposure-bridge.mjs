// A local garment band can be continued across a gap when surviving source material brackets it.
// Scan digital lines in equally spaced orientations; consecutive samples are always adjacent cells.
const angles=Array.from({length:48},(_,i)=>Math.PI*i/48);

export function bridgeMaterial(grid,missing,material,restFront,solid=false) {
  const {w,h,inside}=grid,mask=new Uint8Array(missing.length);
  for(const angle of angles){
    const dx=Math.cos(angle),dy=Math.sin(angle),vertical=Math.abs(dy)>Math.abs(dx);
    const length=vertical?h:w,width=vertical?w:h,slope=vertical?dx/dy:dy/dx;
    const shifts=Int32Array.from({length},(_,t)=>Math.round(t*slope));
    const pixel=(t,u)=>vertical?t*w+u+shifts[t]:(u+shifts[t])*w+t;
    for(let u=Math.min(0,-shifts.at(-1));u<width+Math.max(0,-shifts.at(-1));u++){
      let previous=-1;
      for(let t=0;t<length;t++){
        const k=u+shifts[t];
        if(k<0||k>=width)continue;
        const i=pixel(t,u);
        if(!inside[i]||(material[i]<=4&&restFront[i]<254)){previous=-1;continue;}
        if(material[i]<251)continue;
        if(previous>=0)for(let s=previous+1;s<t;s++){
          const j=pixel(s,u);if(missing[j])mask[j]=1;
        }
        previous=t;
      }
    }
  }
  let unsupported=0;
  for(let i=0;i<mask.length;i++)if(missing[i]&&!mask[i])unsupported++;
  // An opaque original hides a one-cell underlap; paint with alpha must not be composited twice.
  if(solid)for(let i=0;i<mask.length;i++){
    if(!inside[i]||material[i]<=4||restFront[i]<254)continue;
    const touches=j=>mask[j]&&missing[j];
    if(i%w&&touches(i-1)||i%w<w-1&&touches(i+1)||i>=w&&touches(i-w)||i+w<mask.length&&touches(i+w))mask[i]=1;
  }
  return {mask,unsupported};
}
