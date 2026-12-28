import {pngRgba} from './atlas-pixels.mjs';
import {readBase64File} from './import-browser.mjs';

// copyTo with a requested RGBA conversion can premultiply even strictly
// unassociated input. Request native bytes and swap B/R ourselves if needed.
export function pageFrame(bitmap){
  if(!globalThis.VideoFrame||!globalThis.CompressionStream)return;
  const frame=new VideoFrame(bitmap,{timestamp:0});
  if(['RGBA','BGRA','RGBX','BGRX'].includes(frame.format))return frame;
  frame.close();
}

export async function readTile(frame,rect,region,pma){
  const bytes=new Uint8Array(frame.allocationSize({rect}));
  const [{offset,stride}]=await frame.copyTo(bytes,{rect});
  const pixels=tilePixels(bytes,{offset,stride,format:frame.format},region,pma);
  const png=await pngRgba(pixels);
  return {width:region.width,height:region.height,data:await readBase64File(png)};
}

export function tilePixels(bytes,{offset,stride,format},{left,top,w,h,width,height,angle},pma){
  const bgra=format[0]==='B',opaque=format.endsWith('X');
  const r=bgra?2:0,b=bgra?0:2;
  // Packing rotates counter-clockwise. Walk the source in output row order.
  const [start,column,row]={
    0:[0,4,stride],
    90:[(w-1)*stride,-stride,4],
    180:[(h-1)*stride+4*(w-1),-4,-stride],
    270:[4*(h-1),stride,-4]
  }[angle];
  const data=new Uint8ClampedArray(width*height*4);
  const channel=(c,a)=>pma&&a?Math.round(c*255/a):c;
  for(let y=0;y<h;y++){
    let i=offset+start+y*row,dst=((top+y)*width+left)*4;
    for(let x=0;x<w;x++,i+=column){
      const a=opaque?255:bytes[i+3];
      data[dst++]=channel(bytes[i+r],a);
      data[dst++]=channel(bytes[i+1],a);
      data[dst++]=channel(bytes[i+b],a);
      data[dst++]=a;
    }
  }
  return {data,width,height};
}
