import {border} from './atlas-layout.mjs';
import {crc32} from './crc32.mjs';

function dilate(data,stride,region){
  const {x,y,width,height}=region,w=width+2*border,h=height+2*border;
  const ring=new Uint8Array(w*h);
  const index=(i,j)=>4*((y-border+j)*stride+x-border+i);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++)ring[j*w+i]=data[index(i,j)+3]?0:255;
  // Spread only RGB into the transparent margin. Never cross a packed rectangle.
  for(let layer=1;layer<=border;layer++){
    let added=0;
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      if(ring[j*w+i]!==255)continue;
      let r=0,g=0,b=0,count=0;
      for(let v=Math.max(0,j-1);v<=Math.min(h-1,j+1);v++)for(let u=Math.max(0,i-1);u<=Math.min(w-1,i+1);u++){
        if(ring[v*w+u]>=layer)continue;
        const p=index(u,v);r+=data[p];g+=data[p+1];b+=data[p+2];count++;
      }
      if(!count)continue;
      const p=index(i,j);data[p]=r/count;data[p+1]=g/count;data[p+2]=b/count;
      ring[j*w+i]=layer;added++;
    }
    if(!added)break;
  }
}

export function preparePixels(image,regions,pma){
  const {data,width}=image;
  if(pma){
    for(let i=0;i<data.length;i+=4){
      const a=data[i+3];
      for(let c=i;c<i+3;c++)data[c]=Math.round(data[c]*a/255);
    }
  }else for(const region of regions)dilate(data,width,region);
}

function u32(value){
  const out=new Uint8Array(4);new DataView(out.buffer).setUint32(0,value);return out;
}
function chunk(name,bytes){
  const type=new TextEncoder().encode(name);
  return [u32(bytes.length),type,bytes,u32(crc32(type,bytes))];
}

// Encoding from straight RGBA avoids a second canvas premultiplication. Such a
// round trip would discard the color of transparent texels and quantize faint edges.
export async function pngRgba({data,width,height}){
  const byteWidth=4*width,rowsPerBlock=Math.max(1,Math.floor(65536/(byteWidth+1)));
  let row=0;
  const scanlines=new ReadableStream({
    pull(controller){
      const count=Math.min(rowsPerBlock,height-row),block=new Uint8Array(count*(byteWidth+1));
      let n=0;
      for(let j=0;j<count;j++,row++){
        block[n++]=1; // PNG Sub
        const start=row*byteWidth;
        for(let x=0;x<byteWidth;x++)block[n++]=data[start+x]-(x<4?0:data[start+x-4]);
      }
      controller.enqueue(block);
      if(row===height)controller.close();
    }
  });
  const compressed=scanlines.pipeThrough(new CompressionStream('deflate'));
  const idat=new Uint8Array(await new Response(compressed).arrayBuffer());
  const signature=Uint8Array.of(137,80,78,71,13,10,26,10);
  const header=Uint8Array.of(...u32(width),...u32(height),8,6,0,0,0);
  return new Blob([signature,...chunk('IHDR',header),...chunk('IDAT',idat),...chunk('IEND',new Uint8Array())],{type:'image/png'});
}

export async function encodeAtlas(canvas,regions,pma){
  const image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
  preparePixels(image,regions,pma);
  return pngRgba(image);
}
