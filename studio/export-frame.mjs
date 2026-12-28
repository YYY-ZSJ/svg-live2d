import {mountDrawing} from './runtime.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {validateView} from './project-settings.mjs';
import {pruneSurfaceClips} from './skin-surface.mjs';
import {copyRenderedStyles} from './vector-runtime-css.mjs';
import {sourceResourceUses} from './release-resources.mjs';
import {sampleSize,svgRasterizer} from './export-raster.mjs';

export function exportSize(model,options) {
  const view=validateView(options.view??model.view),w=options.width,h=options.height;
  const width=w??Math.max(1,Math.round(h?h*view[2]/view[3]:view[2]));
  const height=h??Math.max(1,Math.round(width*view[3]/view[2]));
  return {view:[...view],...sampleSize(width,height)};
}

// Only reuse a known embedded still. The PNG animation control chunk must
// precede IDAT. If the bounded prefix is inconclusive, paint every frame.
const imageProbeChars=4*1024;
function stillImage({mime,data}={}){
  if(typeof data!=='string')return false;
  if(mime==='image/jpeg')return data.startsWith('/9j/');
  if(mime!=='image/png'||!data.startsWith('iVBORw0KGgo'))return false;
  let bytes;
  try{bytes=atob(data.slice(0,imageProbeChars));}catch{return false;}
  const view=new DataView(Uint8Array.from(bytes,c=>c.charCodeAt(0)).buffer);
  // Eight-byte PNG signature, four-byte length, type, payload and CRC.
  for(let p=8;p+8<=bytes.length;p+=12+view.getUint32(p)){
    const type=bytes.slice(p+4,p+8);
    if(type==='acTL')return false;
    if(type==='IDAT')return true;
  }
  return false;
}

export function checkResources(model) {
  const uris=[...sourceResourceUses(model.source.svg).keys()];
  for(const uri of uris){
    if(uri&&!uri.startsWith('#')&&!uri.startsWith('data:')&&!Object.hasOwn(model.resources??{},uri))throw Error('请先将导出所需资源加入工程：'+uri);
  }
  return uris;
}

function copyFrame(svg,width,height) {
  const clone=svg.cloneNode(true);clone.setAttribute('width',width);clone.setAttribute('height',height);
  copyRenderedStyles(svg,clone);
  pruneSurfaceClips(svg,clone);
  return clone;
}

export function staticXml(svg,width,height) {
  return new XMLSerializer().serializeToString(copyFrame(svg,width,height));
}

export function checkFrameClock(svg){
  if(svg.querySelector('animate,animateTransform,animateMotion,set,discard')||svg.getAnimations({subtree:true}).length)throw Error('请将源 SVG 中的独立动画转为工程时间轴，再导出固定姿态');
  for(const n of svg.querySelectorAll('use'))if(!(n.getAttribute('href')??n.getAttributeNS('http://www.w3.org/1999/xlink','href')??'#').startsWith('#'))throw Error('外部 use 需要先并入源 SVG');
  if([...svg.querySelectorAll('style')].some(n=>/@import\b/i.test(n.textContent)))throw Error('导出独立文件需要把外部样式表并入源 SVG');
}

export async function openExportFrame(model,options,currentFrame,displayPng,mount=mountDrawing) {
  const uris=checkResources(model);
  const {view,width,height}=exportSize(model,options),frame=document.createElement('iframe');
  frame.setAttribute('aria-hidden','true');frame.style.cssText=`position:fixed;left:-100000px;top:0;width:${width}px;height:${height}px;opacity:0;pointer-events:none;border:0`;
  document.body.append(frame);
  try{
    const doc=frame.contentDocument;doc.body.style.cssText='margin:0;width:100vw;height:100vh;overflow:hidden';
    const drawing=mount(doc.body,{...model,view},{pixelRatio:1}),{svg}=drawing;
    checkFrameClock(svg);
    await doc.fonts.ready;
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d',{willReadFrequently:options.format==='gif'||options.readPixels===true});
    let raster,report;
    function render(time,pose,inspectGeometry=false){
      if(time!=null){if(!Number.isFinite(time)||time<0||time>model.animation.duration)throw Error('停帧时间超出工程时间轴');report=drawing.draw(sampleAuthoredMotion(model,time),{animation:true,time,inspectGeometry});}
      else if(pose==null&&currentFrame)report=drawing.draw(currentFrame.pose,{...currentFrame.context,inspectGeometry});
      else report=drawing.draw(pose??model.pose,{inspectGeometry});
      return report;
    }
    function xml(time,pose){render(time,pose);return staticXml(drawing.frame,width,height);}
    function canRepeat(){
      if(mount!==mountDrawing||svg.querySelector('foreignObject,video,script'))return false;
      return uris.every(uri=>uri.startsWith('#')||stillImage(model.resources?.[uri]));
    }
    async function pixels(time,pose,region){
      return rasterize(xml(time,pose),region);
    }
    async function rasterize(source,region){
      const w=region?.width??width,h=region?.height??height;
      if(region){
        exportSize(model,{width:w,height:h});
        source='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+
          [region.x,region.y,w,h].join(' ')+'">'+source+'</svg>';
      }
      if(w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h;raster=null;}
      const blob=displayPng?await displayPng(source):new Blob([source],{type:'image/svg+xml;charset=utf-8'});
      // A supersampled display bitmap can be released as soon as the canvas
      // owns its pixels. Keep the existing image decoder for all other sources.
      const bitmap=options.decodeBitmap&&displayPng&&typeof createImageBitmap==='function'?
        await createImageBitmap(blob).catch(()=>null):null;
      const url=bitmap?null:URL.createObjectURL(blob),image=bitmap??new Image();
      try{
        if(url){image.src=url;await image.decode();}
        raster??=svgRasterizer(ctx,displayPng?'canvas':options.rasterizer??'canvas');
        raster(image);
      }finally{
        if(bitmap)bitmap.close();
        else URL.revokeObjectURL(url);
      }
      return canvas;
    }
    const snapshot=()=>copyFrame(drawing.frame,width,height);
    return {svg,draw:drawing.draw,render,xml,snapshot,pixels,rasterize,canRepeat,view,width,height,observe:()=>report,close:()=>frame.remove()};
  }catch(error){frame.remove();throw error;}
}

export function pngBlob(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('浏览器无法编码这张 PNG')),'image/png'));
}
