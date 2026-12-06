// Chromium's desktop software compositor keeps one texel around each inner tile.
// Render the SVG in those same local coordinates before copying disjoint interiors.
const tileSize=256;
const untiledSize=512;
const border=1;

function tiles(length,size) {
  const result=[];
  for(let start=0;start<length;start+=size-2*border){
    const inset=start===0?0:border,last=start+size>=length;
    const extent=last?length-start:size-border;
    result.push({start,inset,length:extent-inset});
    if(last)break;
  }
  return result;
}

export function svgRasterizer(ctx,mode) {
  if(!['canvas','tiled'].includes(mode))throw Error('画面光栅方式应为 tiled 或 canvas');
  const {width,height}=ctx.canvas;
  const small=width<untiledSize&&height<untiledSize;
  const tileHeight=small||width<tileSize?untiledSize:tileSize;
  const tileWidth=small||height<tileHeight?untiledSize:tileSize;
  if(mode==='canvas'||(width<=tileWidth&&height<=tileHeight))return image=>{
    ctx.clearRect(0,0,width,height);
    ctx.drawImage(image,0,0);
  };
  const scratch=ctx.canvas.ownerDocument.createElement('canvas');
  scratch.width=Math.min(width,tileWidth);scratch.height=Math.min(height,tileHeight);
  const paint=scratch.getContext('2d'),cols=tiles(width,tileWidth),rows=tiles(height,tileHeight);
  return image=>{
    ctx.clearRect(0,0,width,height);
    for(const y of rows)for(const x of cols){
      paint.clearRect(0,0,scratch.width,scratch.height);
      paint.drawImage(image,-x.start,-y.start);
      ctx.drawImage(scratch,x.inset,y.inset,x.length,y.length,
        x.start+x.inset,y.start+y.inset,x.length,y.length);
    }
  };
}
