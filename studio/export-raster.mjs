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

export function sampleSize(width,height,samples=1){
  if(![1,2,4].includes(samples))throw Error('超采样只能选 1、2 或 4 倍');
  const w=width*samples,h=height*samples;
  if(![width,height].every(v=>Number.isSafeInteger(v)&&v>=1)||w>16384||h>16384||w*h>2**26)
    throw Error('导出画幅需要正整数，含超采样的单边上限 16384 px，总面积上限 64 Mi 像素');
  return {width:w,height:h};
}

// The common 2x case reads two adjacent pairs. Keep the final divisions
// floating point so Uint8ClampedArray rounds ties just like the general path.
function reducePairs(source,target,width){
  const stride=width*2*4;
  let p=0;
  for(let row=0;row<source.length;row+=2*stride){
    for(let i=row;i<row+stride;i+=8,p+=4){
      const j=i+stride,a=source[i+3],b=source[i+7],c=source[j+3],d=source[j+7],alpha=a+b+c+d;
      if(alpha===4*255){
        target[p]=(source[i]+source[i+4]+source[j]+source[j+4])/4;
        target[p+1]=(source[i+1]+source[i+5]+source[j+1]+source[j+5])/4;
        target[p+2]=(source[i+2]+source[i+6]+source[j+2]+source[j+6])/4;
      }else if(alpha){
        target[p]=(source[i]*a+source[i+4]*b+source[j]*c+source[j+4]*d)/alpha;
        target[p+1]=(source[i+1]*a+source[i+5]*b+source[j+1]*c+source[j+5]*d)/alpha;
        target[p+2]=(source[i+2]*a+source[i+6]*b+source[j+2]*c+source[j+6]*d)/alpha;
      }
      target[p+3]=alpha/4;
    }
  }
}

// Canvas readback returns straight RGBA. Average premultiplied samples in
// small bands so transparent pixels cannot tint the boundary.
function reduceBand(source,target,width,samples){
  if(samples===2)return reducePairs(source,target,width);
  const stride=width*samples*4,area=samples*samples;
  let p=0;
  for(let y=0;y<source.length;y+=stride*samples){
    for(let x=0;x<stride;x+=4*samples){
      let r=0,g=0,b=0,a=0;
      for(let j=0;j<samples;j++){
        let at=y+x+j*stride;
        for(let i=0;i<samples;i++,at+=4){
          const alpha=source[at+3];
          r+=source[at]*alpha;g+=source[at+1]*alpha;b+=source[at+2]*alpha;a+=alpha;
        }
      }
      if(a){target[p]=r/a;target[p+1]=g/a;target[p+2]=b/a;}
      target[p+3]=a/area;p+=4;
    }
  }
}

export function areaReducer(width,height,samples){
  if(samples===1)return canvas=>canvas;
  const size=sampleSize(width,height,samples),canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const output=canvas.getContext('2d',{willReadFrequently:true});
  const maxReadPixels=1024*1024,rows=Math.max(1,Math.floor(maxReadPixels/(size.width*samples)));
  return source=>{
    if(source.width!==size.width||source.height!==size.height)throw Error('采样画幅和输出尺寸不符');
    const input=source.getContext('2d');
    for(let y=0;y<height;y+=rows){
      const count=Math.min(rows,height-y);
      const src=input.getImageData(0,y*samples,size.width,count*samples);
      const dst=output.createImageData(width,count);
      reduceBand(src.data,dst.data,width,samples);
      output.putImageData(dst,0,y);
    }
    return canvas;
  };
}
