// Every offset has absolute coefficients 1/8 + 3/8 per axis. Above this
// minification span the texture shader uses a single centred sample.
export const maxTapSpan=12;
// Farthest bilinear texel, sample offset, and one pixel for rounding.
export const filterGuard=mip=>Math.ceil(1.5*(1<<mip)+maxTapSpan/2)+1;

function opaqueColor(page,x,y,w,h){
  let ctx=page.getContext?.('2d');
  if(!ctx){
    // Prebuilt pages are decoded ImageBitmaps. Check their actual pixels too.
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(page,x,y,w,h,0,0,w,h);
    x=y=0;
  }
  const data=ctx.getImageData(x,y,w,h).data;
  if(data[3]!==255)return;
  const pixels=new Uint32Array(data.buffer,data.byteOffset,w*h);
  for(let i=1;i<pixels.length;i++)if(pixels[i]!==pixels[0])return;
  return [data[0]/255,data[1]/255,data[2]/255];
}

function solidInterior(page,region,mip){
  const cell=1<<mip;
  if(!region||page.width%cell||page.height%cell)return;
  // Ignore the transparent apron and one silhouette pixel.
  const edge=cell+1,guard=filterGuard(mip);
  const {x,y,width,height}=region,w=width-2*edge,h=height-2*edge;
  if(w<=2*guard||h<=2*guard)return;
  const color=opaqueColor(page,x+edge,y+edge,w,h);
  if(!color)return;
  const bounds=[(x+width/2)/page.width,(y+height/2)/page.height,
    (w/2-guard)/page.width,(h/2-guard)/page.height];
  return {bounds,color};
}

// At most one comparison per fragment. A large flat backdrop can cover most
// of the frame. Mixed colours, alpha and mip footprints near its edge stay sampled.
export function solidInteriors({layers,pages},mip){
  const largest=[];
  for(const {region,page,mesh} of layers){
    if(mesh||!region)continue;
    const prev=largest[page];
    if(!prev||region.width*region.height>prev.width*prev.height)largest[page]=region;
  }
  const fills=pages.map((p,i)=>solidInterior(p,largest[i],mip));
  return fills.some(Boolean)?fills:null;
}
