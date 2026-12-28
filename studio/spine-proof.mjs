import {at,invert,mul,triangleFrame} from './geometry.mjs';
import {trianglePixelRuns,runPath} from './skin-pixel-ownership.mjs';
import {pngBlob} from './export-frame.mjs';

const maxSide=320;
function surface(w,h){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  return canvas.getContext('2d',{willReadFrequently:true});
}
export function proofPixels(source,limit=maxSide){
  const scale=Math.min(1,limit/Math.max(source.width,source.height));
  return resize(source,Math.ceil(source.width*scale),Math.ceil(source.height*scale));
}
function resize(source,w,h){
  const ctx=surface(w,h);
  ctx.imageSmoothingQuality='high';ctx.drawImage(source,0,0,w,h);
  return ctx.getImageData(0,0,w,h);
}

function tint(image,layer){
  const {width,height,data}=image,ctx=surface(width,height);
  if(layer.light==='ffffff'&&layer.dark==='000000')ctx.putImageData(image,0,0);
  else{
    const ink=new Uint8ClampedArray(data);
    for(let k=0;k<3;k++){
      const decode=hex=>parseInt(hex.slice(2*k,2*k+2),16);
      const base=decode(layer.dark),scale=(decode(layer.light)-base)/255;
      for(let i=k;i<data.length;i+=4)ink[i]=base+scale*data[i];
    }
    ctx.putImageData(new ImageData(ink,width,height),0,0);
  }
  return ctx.canvas;
}

function paint(ctx,stage,layer,image){
  if(!layer.alpha)return;
  const {uvs,triangles}=layer,tile=tint(image,layer);
  const xy=layer.points.map(p=>at(stage,p));
  const uv=xy.map((_,i)=>[uvs[i*2]*tile.width,uvs[i*2+1]*tile.height]);
  const view={top:0,left:0,right:ctx.canvas.width,bottom:ctx.canvas.height};
  ctx.globalAlpha=layer.alpha;
  for(let i=0;i<triangles.length;i+=3){
    const face=triangles.slice(i,i+3),points=face.map(j=>xy[j]);
    const runs=trianglePixelRuns(points,view);
    if(!runs.length)continue;
    const matrix=mul(triangleFrame(points),invert(triangleFrame(face.map(j=>uv[j]))));
    ctx.save();ctx.clip(new Path2D(runPath(runs)));ctx.setTransform(...matrix);
    ctx.drawImage(tile,0,0);ctx.restore();
  }
}

// Compare premultiplied channels so invisible RGB cannot hide or inflate an error.
export function pixelDelta(a,b,diff){
  let sum=0,peak=0,different=0,visible=0;
  for(let i=0;i<a.length;i+=4){
    const aa=a[i+3],ba=b[i+3];
    if(aa||ba)visible++;
    let error=Math.abs(aa-ba);
    sum+=error;
    for(let k=i;k<i+3;k++){
      const d=Math.abs(a[k]*aa-b[k]*ba)/255;
      sum+=d;error=Math.max(error,d);
    }
    peak=Math.max(peak,error);
    if(error>16)different++;
    diff[i]=error*4;diff[i+1]=error;diff[i+2]=error*2;diff[i+3]=255;
  }
  return {mae:sum/a.length,peak,pixelsOver16:different,visiblePixels:visible};
}

export function rigProof(spec,parts,samples){
  const textures=new Map(parts.map(p=>[p.region.name,p.proof]));
  const {width,height}=spec,scale=Math.min(1,maxSide/Math.max(width,height));
  const w=Math.ceil(width*scale),h=Math.ceil(height*scale);
  const density=Math.min(1,1024/Math.max(width,height));
  const rw=Math.ceil(width*density),rh=Math.ceil(height*density);
  const stage=[rw/width,0,0,-rh/height,rw/2,rh/2],board=surface(3*w,samples*h);
  const ctx=surface(rw,rh),diff=ctx.createImageData(w,h),frames=[];
  function compare(source,layers,metrics){
    const original=proofPixels(source),row=frames.length*h;
    ctx.clearRect(0,0,rw,rh);
    for(const layer of layers)paint(ctx,stage,layer,textures.get(layer.name));
    const baked=resize(ctx.canvas,w,h);
    const delta=pixelDelta(original.data,baked.data,diff.data);
    board.putImageData(original,0,row);board.putImageData(baked,w,row);board.putImageData(diff,2*w,row);
    frames.push({...metrics,...delta});
  }
  const result={width:w,height:h,comparison:'rig-check.png',frames};
  return {compare,result,image:()=>pngBlob(board.canvas)};
}
