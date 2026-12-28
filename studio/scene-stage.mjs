import {sampleSize,areaReducer} from './export-raster.mjs';
import {sceneImpact} from './scene-impact.mjs';
import {lettering} from './scene-lettering.mjs';
import {passesAt} from './scene-sequence.mjs';
import {mul} from './geometry.mjs';
import {cameraMatrix,itemMatrix} from './scene-placement.mjs';
import {canvasActor} from './scene-canvas-actor.mjs';
import {mountDrawing} from './runtime.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {checkFrameClock,checkResources,staticXml,pngBlob} from './export-frame.mjs';
import {locate,actorModel,actorTime,transformAt} from './scene-model.mjs';
import {sceneImage} from './scene-landscape.mjs';

export {cameraMatrix};
const previewSteps=4;
function place(row,mat,opacity){
  row.mat=mat;row.opacity=opacity;
  row.node.style.transform='matrix('+mat.join(',')+')';row.node.style.opacity=opacity;
}
function mountActor(host,film,actor,options){
  const model=actorModel(film,actor),[,,w,h]=model.view,node=document.createElement('div');
  checkResources(model);
  node.style.cssText='position:absolute;inset:0;transform-origin:0 0;overflow:hidden;width:'+w+'px;height:'+h+'px';
  host.append(node);
  const root=node.attachShadow({mode:'open'});
  const layer=options.mountActor?.({model,actor,exporting:options.exporting});
  const drawing=layer?canvasActor(root,model,layer,options.onError):mountDrawing(root,model,{pixelRatio:1});
  if(!layer)checkFrameClock(drawing.svg);
  return {model,actor,drawing,w,h,node};
}
// Mesh coverage is evaluated in device pixels. During export the actor is first
// painted at its own raster size, then placed by the shot's canvas transform.
function setActorResolution({node,w,h,mat},samples){
  const scale=Math.hypot(mat[0],mat[1])*samples;
  const width=Math.ceil(w*scale),height=Math.ceil(h*scale);
  if(width*height>2**26||Math.max(width,height)>16384)throw Error('镜头放大后角色像素超过画幅上限，请缩小镜头或分层渲染');
  node.style.transform='none';
  node.style.width=width+'px';node.style.height=height+'px';
  return {width,height};
}
function drawActor(row,local,fps,view,preview,samples){
  const {actor:a,model,drawing,w,h,node}=row;
  row.active=local>=a.start&&local<a.end;
  node.style.visibility=row.active?'visible':'hidden';
  if(!row.active)return;
  const t=local-a.start,v={...transformAt(a.keys,t),...preview};
  place(row,mul(view,itemMatrix(v,w,h,a.mirror)),v.opacity);
  const size=samples?setActorResolution(row,samples):null;
  const time=actorTime(a,t/fps,model.animation.duration);
  const context={time,animation:true};
  if(drawing.ready){
    // Keep preview render targets stable while a camera zooms through fractional scales.
    const scale=Math.min(1,Math.ceil(Math.hypot(row.mat[0],row.mat[1])*previewSteps)/previewSteps);
    Object.assign(context,{local,fps},size??{width:Math.ceil(w*scale),height:Math.ceil(h*scale)});
  }
  row.report=drawing.draw(sampleAuthoredMotion(model,time),context);
  row.time=time;
}

function closeShot({actors,host}){
  for(const row of actors)row.drawing.close?.();
  host.remove();
}
function mountShot(stage,film,shot,options){
  const group=film.groups.find(g=>g.id===shot.background);
  const host=document.createElement('div');
  host.style.cssText='position:absolute;inset:0;overflow:hidden';stage.append(host);
  const layers=(group?.layers??[]).map(p=>{
    const node=new Image();node.src=sceneImage(p);node.draggable=false;
    node.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform-origin:0 0';
    host.append(node);return {node,p};
  });
  const actors=[];
  try{
    for(const actor of shot.actors)actors.push(mountActor(host,film,actor,options));
  }catch(error){closeShot({actors,host});throw error;}
  return {group,layers,actors,shot,host};
}

function backdrop(ctx,row,w,h){
  const {node,mat,opacity}=row,s=Math.max(w/node.naturalWidth,h/node.naturalHeight);
  ctx.save();ctx.transform(...mat);ctx.globalAlpha=opacity;
  ctx.drawImage(node,(node.naturalWidth-w/s)/2,(node.naturalHeight-h/s)/2,w/s,h/s,0,0,w,h);
  ctx.restore();
}
// A direct SVG draw also rotates each clip. Resolve touching mesh clips
// on one pixel grid first, then rotate the complete actor.
function flattenedMesh(scratch,image){
  const tile=scratch.canvas;
  if(tile.width!==image.width||tile.height!==image.height){
    tile.width=image.width;tile.height=image.height;
  }else scratch.clearRect(0,0,tile.width,tile.height);
  scratch.drawImage(image,0,0);
  return tile;
}

async function paintActor(ctx,row,scratch){
  const {w,h,mat,opacity,node}=row;
  function composite(layer){
    ctx.save();ctx.transform(...mat);ctx.globalAlpha=opacity;
    try{ctx.drawImage(layer,0,0,w,h);}finally{ctx.restore();}
  }
  if(row.drawing.canvas)return composite(row.drawing.canvas);
  const image=new Image();
  const xml=staticXml(row.drawing.frame,node.clientWidth,node.clientHeight);
  image.src=URL.createObjectURL(new Blob([xml],{type:'image/svg+xml;charset=utf-8'}));
  try{
    await image.decode();
    const layer=Object.keys(row.report.modeling.meshes).length?flattenedMesh(scratch,image):image;
    composite(layer);
  }finally{URL.revokeObjectURL(image.src);}
}

function drawShot(mounted,pass,film,transparent,preview,samples){
  const {width,height}=film,{local,shot,left,right,weight}=pass,{host,actors}=mounted;
  const camera={...transformAt(shot.camera,local),...preview?.camera},view=cameraMatrix(film,camera);
  const opacity=weight*camera.opacity;
  host.style.opacity=opacity;
  // Mask the finished shot. A clip path can antialias each backdrop separately at a scaled edge.
  const wipe=left!==0||right!==width;
  host.style.mixBlendMode=weight<1||wipe?'plus-lighter':'normal';
  host.style.maskImage=wipe?'linear-gradient(to right,transparent '+left+'px,#000 '+left+'px '+right+'px,transparent '+right+'px)':'none';
  host.style.backgroundColor=transparent?'transparent':mounted.group?.color??'transparent';
  for(const row of mounted.layers){
    const p=row.p;
    row.node.hidden=transparent;
    const center={x:width/2+p.x,y:height/2+p.y,angle:0,scale:p.scale};
    place(row,mul(cameraMatrix(film,camera,p.depth),itemMatrix(center,width,height)),p.opacity);
  }
  for(const [i,row] of actors.entries())drawActor(row,local,film.fps,view,i===preview?.actor?preview.value:null,samples);
  return {...mounted,...pass,camera,view,opacity};
}

async function paintShot(ctx,shot,transparent,scratch,film,omit){
  const {width,height}=film,{left,right,opacity}=shot;
  ctx.clearRect(0,0,width,height);
  ctx.save();
  try{
    ctx.beginPath();ctx.rect(left,0,right-left,height);ctx.clip();
    if(!transparent&&shot.group){
      ctx.fillStyle=shot.group.color;ctx.fillRect(0,0,width,height);
      for(const row of shot.layers){await row.node.decode();backdrop(ctx,row,width,height);}
    }
    const excluded=omit&&shot.index===omit.shot?shot.actors[omit.actor]:null;
    for(const row of shot.actors)if(row!==excluded&&row.active&&row.opacity)await paintActor(ctx,row,scratch);
    if(opacity<1){
      ctx.globalCompositeOperation='destination-in';ctx.globalAlpha=opacity;
      ctx.fillRect(0,0,width,height);
    }
  }finally{ctx.restore();}
}

function sceneView(host,film,options,samples){
  const config={...options,exporting:Boolean(samples)};
  const {width,height}=film;
  host.style.width=width+'px';host.style.height=height+'px';
  host.style.isolation='isolate';host.replaceChildren();
  const captions=lettering(host,film);
  let current=[];
  function draw(frame,transparent=false,preview,focus){
    const at=locate(film,frame,focus),passes=passesAt(at,width);
    for(const old of current)if(!passes.some(p=>p.shot===old.shot))closeShot(old);
    current=passes.map(pass=>{
      const mounted=current.find(m=>m.shot===pass.shot)??mountShot(host,film,pass.shot,config);
      return drawShot(mounted,pass,film,transparent,pass.index===at.index?preview:null,samples);
    });
    captions?.draw(frame);
    const {camera,view,actors}=current.find(r=>r.index===at.index);
    return {frame,index:at.index,local:at.local,camera,view,actors,blend:at.blend};
  }
  function close(){for(const shot of current)closeShot(shot);current=[];}
  async function ready(){
    await Promise.all(current.flatMap(s=>s.actors.filter(r=>r.active&&r.drawing.ready).map(r=>r.drawing.ready())));
  }
  return {draw,ready,close,captions,get shots(){return current;}};
}

function frameRenderer(root,film,options,samples){
  const {width,height}=film,size=sampleSize(width,height,samples);
  const reduce=areaReducer(width,height,samples);
  const render=sceneView(root,film,options,samples);
  const scratch=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  function surface(){
    const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.scale(samples,samples);
    return ctx;
  }
  const ctx=surface();
  let extra;
  async function repaint(transparent,opaque,omit){
    const [first,second]=render.shots;
    await paintShot(ctx,first,transparent,scratch,film,omit);
    if(second){
      extra??=surface();
      await paintShot(extra,second,transparent,scratch,film,omit);
      ctx.save();ctx.globalCompositeOperation='lighter';ctx.drawImage(extra.canvas,0,0,width,height);ctx.restore();
    }
    render.captions?.paint(ctx,samples);
    if(opaque){
      ctx.save();ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#fff';
      ctx.fillRect(0,0,width,height);ctx.restore();
    }
    return reduce(ctx.canvas);
  }
  async function compose(frame,transparent,opaque,probe){
    render.draw(frame,transparent);
    await Promise.all([document.fonts.ready,render.ready()]);
    if(probe)return sceneImpact(omit=>repaint(transparent,opaque,omit),probe);
    return repaint(transparent,opaque);
  }
  return {compose,samples,close:render.close};
}

export function sceneStage(host,film,options={}){
  const preview=sceneView(host,film,options);
  const root=document.createElement('div');
  root.style.cssText='position:fixed;left:0;top:0;opacity:0;pointer-events:none;contain:strict';
  root.inert=true;
  let renderer,releasePending=false;
  async function pixels(frame,transparent=false,opaque=false,samples=1,probe){
    if(root.isConnected)throw Error('上一帧仍在导出，请依次请求画面');
    document.body.append(root);
    try{
      if(renderer?.samples!==samples){
        renderer?.close();renderer=undefined;
        renderer=frameRenderer(root,film,options,samples);
      }
      return await renderer.compose(frame,transparent,opaque,probe);
    }
    finally{root.remove();if(releasePending)releaseFrames();}
  }
  function releaseFrames(){
    releasePending=root.isConnected;
    if(releasePending)return;
    renderer?.close();renderer=undefined;root.replaceChildren();
  }
  function close(){preview.close();releaseFrames();}
  const impact=({frame,transparent=false,supersample=1,samples})=>pixels(frame,transparent,!transparent,supersample,samples);
  return {draw:preview.draw,ready:preview.ready,close,pixels,impact,releaseFrames,png:async(...args)=>pngBlob(await pixels(...args))};
}
