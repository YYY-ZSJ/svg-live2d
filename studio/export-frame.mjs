import {mountDrawing} from './runtime.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {validateView} from './project-settings.mjs';
import {sourceResourceUses} from './release-resources.mjs';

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
  // The runtime rewrites selector rules through CSSOM when the pose changes the original ancestry.
  const original=[...svg.querySelectorAll('style')];
  [...clone.querySelectorAll('style')].forEach((n,i)=>{
    if(original[i].sheet)n.textContent=[...original[i].sheet.cssRules].map(r=>r.cssText).join('\n');
  });
  return new XMLSerializer().serializeToString(clone);
}

export async function openExportFrame(model,options) {
  checkResources(model);
  const {view,width,height}=exportSize(model,options),frame=document.createElement('iframe');
  frame.setAttribute('aria-hidden','true');frame.style.cssText=`position:fixed;left:-100000px;top:0;width:${width}px;height:${height}px;opacity:0;pointer-events:none;border:0`;
  document.body.append(frame);
  try{
    const doc=frame.contentDocument;doc.body.style.cssText='margin:0;width:100vw;height:100vh;overflow:hidden';
    const drawing=mountDrawing(doc.body,{...model,view}),{svg}=drawing;
    if(svg.querySelector('animate,animateTransform,animateMotion,set,discard')||svg.getAnimations({subtree:true}).length)throw Error('请将源 SVG 中的独立动画转为工程时间轴，再导出固定姿态');
    for(const n of svg.querySelectorAll('use'))if(!(n.getAttribute('href')??n.getAttributeNS('http://www.w3.org/1999/xlink','href')??'#').startsWith('#'))throw Error('外部 use 需要先并入源 SVG');
    if([...svg.querySelectorAll('style')].some(n=>/@import\b/i.test(n.textContent)))throw Error('导出独立文件需要把外部样式表并入源 SVG');
    await doc.fonts.ready;
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d',{willReadFrequently:options.format==='gif'||options.readPixels===true});let report;
    function render(time,pose,inspectGeometry=false){
      if(time!=null){if(!Number.isFinite(time)||time<0||time>model.animation.duration)throw Error('停帧时间超出工程时间轴');report=drawing.draw(sampleAuthoredMotion(model,time),{animation:true,time,inspectGeometry});}
      else report=drawing.draw(pose??model.pose,{inspectGeometry});
      return report;
    }
    function xml(time,pose){render(time,pose);return staticXml(svg,width,height);}
    async function pixels(time,pose){
      const url=URL.createObjectURL(new Blob([xml(time,pose)],{type:'image/svg+xml;charset=utf-8'})),image=new Image();
      try{image.src=url;await image.decode();ctx.clearRect(0,0,width,height);ctx.drawImage(image,0,0);}
      finally{URL.revokeObjectURL(url);}
      return canvas;
    }
    return {svg,render,xml,pixels,view,width,height,observe:()=>report,close:()=>frame.remove()};
  }catch(error){frame.remove();throw error;}
}

export function pngBlob(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('浏览器无法编码这张 PNG')),'image/png'));
}
