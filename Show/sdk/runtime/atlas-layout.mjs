// Stable height order, no rotation. Keep a duplicate border for bilinear sampling.
export const border=2;
export function textureBytes({width,height},maxMip){
  let bytes=0;
  for(let i=0;i<=maxMip;i++)bytes+=(width>>i)*(height>>i)*4;
  return bytes;
}
const bySize=(a,b)=>b.height-a.height||b.width-a.width;
function shelves(ordered,maxWidth,maxHeight,pad){
  const pages=[];
  let page,x=0,y=0,shelf=0;
  for(const item of ordered){
    const w=item.width+2*pad,h=item.height+2*pad;
    if(w>maxWidth||h>maxHeight){
      const id=item.target||item.name;
      throw Error('部件「'+id+'」含边距需要 '+w+' × '+h+' 像素，超过当前图集页边长 '+maxWidth+'，请增大页边长或降低倍率');
    }
    if(x+w>maxWidth){y+=shelf;x=0;shelf=0;}
    if(!page||y+h>maxHeight){
      x=y=shelf=0;
      page={name:'images/atlas-'+(pages.length+1)+'.png',width:0,height:0,regions:[]};
      pages.push(page);
    }
    const {name,width,height}=item;
    page.regions.push({name,width,height,x:x+pad,y:y+pad});
    x+=w;shelf=Math.max(shelf,h);
    page.width=Math.max(page.width,x);page.height=Math.max(page.height,y+h);
  }
  return pages;
}

export function layoutPages(regions,limit){
  if(!Number.isInteger(limit)||limit<16||limit>8192)throw Error('图集边长应为 16–8192 的整数');
  return shelves([...regions].sort(bySize),limit,limit,border);
}

// Keep mip levels aligned on each actor's sheet. Trying the former uniform
// grid width guarantees that any layout which already fit can still fit.
export function overlayPage(layers,limit,edge){
  const align=n=>Math.ceil(n/edge)*edge;
  const cells=layers.map(({width,height},name)=>({name,width:align(width),height:align(height)})).sort(bySize);
  const w=Math.max(...cells.map(c=>c.width))+2*edge,h=cells[0].height+2*edge;
  if(w>limit||h>limit)throw Error('动态材质超出单页上限');
  const columns=Math.max(Math.ceil(cells.length/Math.floor(limit/h)),Math.ceil(Math.sqrt(cells.length*h/w)));
  const uniform=Math.min(columns,Math.floor(limit/w))*w;
  const square=Math.sqrt(cells.reduce((n,c)=>n+(c.width+2*edge)*(c.height+2*edge),0));
  const widths=[uniform,square,Math.floor(square/w)*w,limit];
  let best;
  for(const width of new Set(widths)){
    if(width<w||width>limit)continue;
    const [page,overflow]=shelves(cells,width,limit,edge);
    if(!overflow&&(!best||page.width*page.height<best.width*best.height))best=page;
  }
  if(!best)throw Error('动态材质超出单页上限');
  return best;
}

export function place(ctx,tile,{x,y,width:w,height:h}){
  const slices=n=>[[0,1,-border,border],[0,n,0,n],[n-1,1,n,border]];
  for(const [sx,sw,dx,dw] of slices(w))for(const [sy,sh,dy,dh] of slices(h))
    ctx.drawImage(tile,sx,sy,sw,sh,x+dx,y+dy,dw,dh);
}
