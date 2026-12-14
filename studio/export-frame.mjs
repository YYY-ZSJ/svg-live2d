import {mountDrawing} from './runtime.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {validateView} from './project-settings.mjs';
import {copyRenderedStyles} from './vector-runtime-css.mjs';
import {sourceResourceUses} from './release-resources.mjs';
import {svgRasterizer} from './export-raster.mjs';

export function exportSize(model,options) {
  const view=validateView(options.view??model.view),w=options.width,h=options.height;
  const width=w??Math.max(1,Math.round(h?h*view[2]/view[3]:view[2]));
  const height=h??Math.max(1,Math.round(width*view[3]/view[2]));
  if(![width,height].every(v=>Number.isSafeInteger(v)&&v>=1&&v<=16384)||width*height>67108864)throw Error('导出画幅需要正整数，单边上限 16384 px，总面积上限 64 Mi 像素');
  return {view:[...view],width,height};
}

function checkResources(model) {
  for(const uri of sourceResourceUses(model.source.svg).keys()){
    if(uri&&!uri.startsWith('#')&&!uri.startsWith('data:')&&!Object.hasOwn(model.resources??{},uri))throw Error('请先将导出所需资源加入工程：'+uri);
  }
}

function staticXml(svg,width,height) {
  const clone=svg.cloneNode(true);clone.setAttribute('width',width);clone.setAttribute('height',height);
  copyRenderedStyles(svg,clone);
  return new XMLSerializer().serializeToString(clone);
}

export async function openExportFrame(model,options,currentFrame,displayPng,mount=mountDrawing) {
  checkResources(model);
  const {view,width,height}=exportSize(model,options),frame=document.createElement('iframe');
  frame.setAttribute('aria-hidden','true');frame.style.cssText=`position:fixed;left:-100000px;top:0;width:${width}px;height:${height}px;opacity:0;pointer-events:none;border:0`;
  document.body.append(frame);
  try{
    const doc=frame.contentDocument;doc.body.style.cssText='margin:0;width:100vw;height:100vh;overflow:hidden';
    const drawing=mount(doc.body,{...model,view},{pixelRatio:1}),{svg}=drawing;
    if(svg.querySelector('animate,animateTransform,animateMotion,set,discard')||svg.getAnimations({subtree:true}).length)throw Error('请将源 SVG 中的独立动画转为工程时间轴，再导出固定姿态');
    for(const n of svg.querySelectorAll('use'))if(!(n.getAttribute('href')??n.getAttributeNS('http://www.w3.org/1999/xlink','href')??'#').startsWith('#'))throw Error('外部 use 需要先并入源 SVG');
    if([...svg.querySelectorAll('style')].some(n=>/@import\b/i.test(n.textContent)))throw Error('导出独立文件需要把外部样式表并入源 SVG');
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
    async function pixels(time,pose){
      const source=xml(time,pose);
      const blob=displayPng?await displayPng(source):new Blob([source],{type:'image/svg+xml;charset=utf-8'});
      const url=URL.createObjectURL(blob),image=new Image();
      try{image.src=url;await image.decode();raster??=svgRasterizer(ctx,displayPng?'canvas':options.rasterizer??'canvas');raster(image);}
      finally{URL.revokeObjectURL(url);}
      return canvas;
    }
    return {svg,render,xml,pixels,view,width,height,observe:()=>report,close:()=>frame.remove()};
  }catch(error){frame.remove();throw error;}
}

export function pngBlob(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('浏览器无法编码这张 PNG')),'image/png'));
}
