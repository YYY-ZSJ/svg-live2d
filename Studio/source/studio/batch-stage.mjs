import {canvasScreen} from './canvas-screen.mjs';
import {createInstance} from './web-runtime.mjs';
import {compileAtlas} from './batch-atlas.mjs';
import {batchPose} from './batch-pose.mjs';
import {webglBatch} from './batch-webgl.mjs';

export function gridCell(index,count){
  const cols=Math.ceil(Math.sqrt(count)),rows=Math.ceil(count/cols);
  return [(index%cols)/cols,Math.floor(index/cols)/rows,1/cols,1/rows];
}

const centered={x:.5,y:.5,mode:'meet'};
export function modelFit(model){
  const value=model.source.svg[1].preserveAspectRatio?.trim();
  if(!value)return centered;
  const match=/^(?:none|x(Min|Mid|Max)Y(Min|Mid|Max))(?:\s+(meet|slice))?$/.exec(value);
  if(!match)return centered;
  if(!match[1])return {x:0,y:0,mode:'none'};
  const anchor={Min:0,Mid:.5,Max:1};
  return {x:anchor[match[1]],y:anchor[match[2]],mode:match[3]??'meet'};
}

export function actorFrame(rect,width,height,[x,y,w,h],fit=centered){
  const [u,v,a,b]=rect;
  let sx=width*a/w,sy=height*b/h;
  if(fit.mode!=='none')sx=sy=fit.mode==='slice'?Math.max(sx,sy):Math.min(sx,sy);
  const dx=(u+a*fit.x)*width-(x+w*fit.x)*sx,dy=(v+b*fit.y)*height-(y+h*fit.y)*sy;
  return {viewport:[sx,0,0,sy,dx,dy],clip:[u*width,(1-v-b)*height,(u+a)*width,(1-v)*height]};
}

// The shared atlas is immutable. Each actor owns its clock, layers, constraints, inputs and geometry.
export async function createBatch(model,options){
  const stage=await openBatchStage(model,options),profile=!!options?.profile;
  function add({onEvent,physicsClock,...placement}={}){
    return stage.attach(placement,(screen,bind)=>createInstance(model,{onEvent,physicsClock,
      renderer:source=>bind(batchPose(source,stage.atlas,screen))}));
  }
  return {canvas:stage.canvas,add,render:()=>stage.render(),dispose:stage.dispose,get stats(){return stage.stats;},
    update(dt){
      const start=profile&&performance.now();
      stage.advance(dt);
      return stage.render(profile?{advanceMs:performance.now()-start}:undefined);
    }};
}

export async function openBatchStage(model,{host,pixelRatio=devicePixelRatio,scale,atlasSize=4096,atlas:source,sampling='mipmap',signal,profile=false}={}){
  if(!Object.isFrozen(model)||!host?.isConnected)throw Error('请使用 loadModel 和已挂载的容器');
  if(!(Number.isFinite(pixelRatio)&&pixelRatio>0))throw Error('像素比无效');
  if(!['nearest','linear','mipmap'].includes(sampling))throw Error('纹理采样应为 nearest、linear 或 mipmap');
  const canvas=document.createElement('canvas'),actors=new Set();
  canvas.style.cssText='display:block;width:100%;height:100%;min-width:0;min-height:0;grid-column:1/-1';
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true});
  if(!gl)throw Error('浏览器没有 WebGL 2 支持');
  const fit=modelFit(model),{viewport}=actorFrame([0,0,1,1],host.clientWidth,host.clientHeight,model.view,fit);
  const displayScale=pixelRatio*Math.max(viewport[0],viewport[3]);
  let atlas,gpu;
  try{
    atlas=await compileAtlas(model,scale??Math.max(1,displayScale*1.5),Math.min(atlasSize,gl.getParameter(gl.MAX_TEXTURE_SIZE)),source,signal);
    signal?.throwIfAborted();
    gpu=webglBatch(gl,atlas,sampling);
  }catch(error){
    atlas?.pages.forEach(p=>p.close?.());
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    throw error;
  }
  let disposed=false,lost=false,stats={};
  host.append(canvas);
  const lose=event=>{event.preventDefault();lost=true;};
  function restore(){
    if(disposed)return;
    gpu=webglBatch(gl,atlas,sampling);lost=false;render();
  }
  canvas.addEventListener('webglcontextlost',lose);
  canvas.addEventListener('webglcontextrestored',restore);
  const alive=()=>{if(disposed)throw Error('画布已释放');};
  function attach({rect=[0,0,1,1],screenMatrix},create){
    alive();
    const entry={};
    function place(box){
      if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite)||box[2]<=0||box[3]<=0)
        throw Error('请提供归一化矩形 [x,y,宽,高]');
      entry.rect=[...box];
    }
    place(rect);
    const screen=screenMatrix??(()=>{
      const [width,height]=stats.width?[canvas.width,canvas.height]:dimensions();
      const {viewport}=actorFrame(entry.rect,width,height,model.view,fit);
      return canvasScreen(canvas,width,height).multiply(new DOMMatrix(viewport));
    });
    const instance=create(screen,pose=>entry.pose=pose);
    const free=instance.dispose;
    entry.actor=instance;
    instance.place=place;
    instance.dispose=()=>{actors.delete(entry);entry.pose=null;free();};
    actors.add(entry);return instance;
  }
  function dimensions(){
    return [Math.max(1,Math.round(canvas.clientWidth*pixelRatio)),Math.max(1,Math.round(canvas.clientHeight*pixelRatio))];
  }
  function render(timers){
    alive();
    const start=profile&&performance.now();
    if(lost)return {contextLost:true};
    const [width,height]=dimensions();
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    let extra;
    if(atlas.nested.length){
      extra={vertices:0,indices:0};
      for(const {pose} of actors)pose.prepare(extra);
    }
    const draw=profile&&performance.now();
    gpu.begin(actors.size,extra);
    let index=0;
    for(const {rect,pose} of actors){
      const {viewport,clip}=actorFrame(rect,width,height,model.view,fit);
      pose.paint(gpu,viewport,clip,index++);
    }
    const submit=profile&&performance.now();
    stats={width,height,count:actors.size,...gpu.finish(),textureScale:atlas.scale,atlasPages:atlas.pages.length,sampling,prebuilt:!!source};
    if(profile)stats.timings={...timers,layoutMs:draw-start,geometryMs:submit-draw,submitMs:performance.now()-submit};
    return stats;
  }
  function dispose(){
    if(disposed)return;disposed=true;
    for(const {actor} of actors)actor.dispose();
    canvas.removeEventListener('webglcontextlost',lose);canvas.removeEventListener('webglcontextrestored',restore);
    gpu.dispose();atlas.pages.forEach(p=>p.close?.());canvas.remove();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return {canvas,atlas,attach,render,dispose,get stats(){return {...stats};},
    advance(dt){alive();for(const {actor} of [...actors])actor.update(dt);}};
}
