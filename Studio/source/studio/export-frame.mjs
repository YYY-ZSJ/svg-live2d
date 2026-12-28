import {mountDrawing} from './runtime.mjs';
import {element} from './svg-dom.mjs';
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

// viewBox alone lets off-camera artwork paint into the margins. Keep only
// whole delivery pixels, even when rendering a larger supersampled surface.
export function viewClip(view,width,height,samples=1){
  const [,,w,h]=view;
  // A decimal view can put an integral edge a few machine units above a pixel.
  const inset=(size,fit)=>Math.max(0,Math.ceil(((size-fit)/2-size*Number.EPSILON)/samples))*samples;
  const x=inset(width,height*w/h),y=inset(height,width*h/w);
  if(2*x>=width||2*y>=height)throw Error('取景区域内没有完整像素，请扩大取景范围或提高采样尺寸');
  return x||y?'inset('+y+'px '+x+'px)':'';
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

function separateViewport(svg){
  const style=getComputedStyle(svg);
  return ['clipPath','maskImage','transform','translate','rotate','scale'].some(k=>style[k]&&style[k]!=='none');
}

function copyFrame(svg,width,height,clip='',samples=1) {
  // A nested svg changes authored root clips, transforms and selector scope.
  // Keep that document in its original CSS viewport as a vector image.
  const isolate=(clip||samples>1)&&separateViewport(svg);
  const scene=svg.cloneNode(true),scale=isolate?samples:1;
  scene.setAttribute('width',width/scale);scene.setAttribute('height',height/scale);
  copyRenderedStyles(svg,scene);
  pruneSurfaceClips(svg,scene);
  if(clip&&!isolate)scene.style.setProperty('clip-path',clip+' border-box','important');
  const writer=new XMLSerializer();
  function xml(){
    // Visibility probes can still hide individual source IDs on the detached tree.
    const source=writer.serializeToString(scene);
    if(!isolate)return source;
    const frame=element('svg',{width,height,viewBox:[0,0,width,height].join(' ')});
    if(clip)frame.style.setProperty('clip-path',clip+' border-box','important');
    frame.append(element('image',{width,height,preserveAspectRatio:'none',
      href:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(source)}));
    return writer.serializeToString(frame);
  }
  return {scene,xml};
}

export function staticXml(svg,width,height,clip='') {
  return copyFrame(svg,width,height,clip).xml();
}

export function checkFrameClock(svg){
  if(svg.querySelector('animate,animateTransform,animateMotion,set,discard')||svg.getAnimations({subtree:true}).length)throw Error('请将源 SVG 中的独立动画转为工程时间轴，再导出固定姿态');
  for(const n of svg.querySelectorAll('use'))if(!(n.getAttribute('href')??n.getAttributeNS('http://www.w3.org/1999/xlink','href')??'#').startsWith('#'))throw Error('外部 use 需要先并入源 SVG');
  if([...svg.querySelectorAll('style')].some(n=>/@import\b/i.test(n.textContent)))throw Error('导出独立文件需要把外部样式表并入源 SVG');
}

export async function openExportFrame(model,options,currentFrame,displayPng,mount=mountDrawing) {
  const uris=checkResources(model);
  const {view,width,height}=exportSize(model,options),frame=document.createElement('iframe');
  const clip=options.clipView&&viewClip(view,width,height,options.supersample);
  frame.setAttribute('aria-hidden','true');frame.style.cssText=`position:fixed;left:-100000px;top:0;width:${width}px;height:${height}px;opacity:0;pointer-events:none;border:0`;
  document.body.append(frame);
  try{
    const doc=frame.contentDocument;doc.body.style.cssText='margin:0;width:100vw;height:100vh;overflow:hidden';
    const drawing=mount(doc.body,{...model,view},{pixelRatio:1}),{svg}=drawing;
    if(options.clipView)svg.setAttribute('preserveAspectRatio','xMidYMid meet');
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
    const snapshot=()=>copyFrame(drawing.frame,width,height,clip,options.clipView?options.supersample:1);
    function xml(time,pose){render(time,pose);return snapshot().xml();}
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
    return {svg,draw:drawing.draw,render,xml,snapshot,pixels,rasterize,canRepeat,view,width,height,observe:()=>report,close:()=>frame.remove()};
  }catch(error){frame.remove();throw error;}
}

export function pngBlob(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('浏览器无法编码这张 PNG')),'image/png'));
}
