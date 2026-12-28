import {at,invert} from './geometry.mjs';
import {sampleSize} from './export-raster.mjs';
import {layerPlacement} from './motion-layers.mjs';
import {actorModel,actorTime,frameRate,transformAt} from './scene-model.mjs';
import {cameraMatrix,itemMatrix} from './scene-placement.mjs';
import {fieldsOnly} from './scene-recipe.mjs';
import {locate,passesAt,totalFrames} from './scene-sequence.mjs';

function filmFrame(film,{frame,at,time}){
  const count=totalFrames(film),fps=film.fps;
  if(!Number.isSafeInteger(count))throw Error('影片总帧数超出安全整数范围');
  if([frame,at,time].filter(v=>v!==undefined).length!==1)throw Error('请选择绝对帧 frame 或秒数 at');
  let seconds=at??time;
  if(Array.isArray(frame)){
    if(frame.length!==2||!Number.isSafeInteger(frame[0])||frame[0]<0||!['number','string'].includes(typeof frame[1]))
      throw Error('frame 需要绝对帧号或 [零起帧号,每秒帧数]');
    seconds=frame[0]/frameRate(frame[1]);
  }else if(frame!==undefined){
    if(!Number.isSafeInteger(frame)||frame<0||frame>=count)throw Error('frame 需要 0 至 '+(count-1)+' 的绝对帧号');
    return frame;
  }
  if(!Number.isFinite(seconds)||seconds<0||seconds>=count/fps)throw Error('at 需要影片内的非负秒数，不能到达片尾');
  // A boundary such as n / (24000 / 1001) can multiply back to n minus
  // one ULP. Compare the frame boundaries on the original seconds clock.
  const n=Math.floor(seconds*fps);
  if(n/fps>seconds)return n-1;
  return (n+1)/fps<=seconds?n+1:n;
}

function positions({width,height},{points,pixels}){
  if(!Array.isArray(points)||!points.length||points.length>24||
    points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))
    throw Error('points 需要 1 至 24 个 [x,y]');
  if(pixels!==undefined){
    if(!Array.isArray(pixels)||pixels.length!==2||!points.every(p=>p.every(Number.isSafeInteger)))
      throw Error('pixels 需要 [画幅宽,画幅高]，点为从零开始的整数像素');
    sampleSize(...pixels);
  }
  return points.map(point=>{
    const stage=pixels?[(point[0]+.5)*width/pixels[0],(point[1]+.5)*height/pixels[1]]:point;
    const [x,y]=stage,state=x<0||x>=width||y<0||y>=height?'outside':'empty';
    return {point,stage,state,candidates:[],total:0};
  });
}

export function actorClock(actor,animation,seconds){
  const time=actorTime(actor,seconds,animation.duration);
  const mode=actor.clip?(actor.overlay?'overlay':'clip'):'master';
  const result={mode,time},layers=[];
  for(const layer of animation.layers??[]){
    const clip=animation.clips.find(c=>c.id===layer.clip);
    const placed=layerPlacement(layer,clip,time,animation.duration);
    // actorModel appends the selected action after the other main tracks.
    if(actor.clip&&layer===animation.layers.at(-1)){
      result.clip=actor.clip;
      result.clipWeight=placed?.weight??0;
      if(placed)result.clipTime=placed.local;
    }else if(placed?.weight)layers.push({id:layer.id,clip:layer.clip,time:placed.local,weight:placed.weight});
  }
  if(layers.length)result.layers=layers.slice(-4);
  if(layers.length>4)result.layerCount=layers.length;
  return result;
}

function collect(film,pass,samples,{cursor=0,limit=4}){
  const {shot,index,local,left,right,weight}=pass;
  const camera=transformAt(shot.camera,local);
  const entry={shot:index,name:shot.name,local,left,right,weight,cameraOpacity:camera.opacity};
  if(!camera.opacity||!weight)return entry;
  const back=invert(cameraMatrix(film,camera));
  const visible=samples.filter(s=>s.state!=='outside'&&s.stage[0]>=left&&s.stage[0]<right);
  const scene=visible.map(s=>at(back,s.stage));
  for(let i=shot.actors.length-1;i>=0&&visible.length;i--){
    const actor=shot.actors[i];
    if(local<actor.start||local>=actor.end)continue;
    const frame=local-actor.start,pose=transformAt(actor.keys,frame);
    if(!pose.opacity)continue;
    const {view:[x,y,w,h],animation}=actorModel(film,actor);
    // Invert each valid placement separately. At the minimum two zooms
    // their product may be too small for the generic affine determinant.
    const unplace=invert(itemMatrix(pose,w,h,actor.mirror));
    let clock;
    for(const [j,s] of visible.entries()){
      const [u,v]=at(unplace,scene[j]);
      if(!(u>=0&&u<w&&v>=0&&v<h))continue;
      s.state='candidates';
      if(s.total++<cursor||s.candidates.length>=limit)continue;
      clock??=actorClock(actor,animation,frame/film.fps);
      s.candidates.push({shot:index,actor:i,name:actor.name,model:actor.model,local:frame,...clock,
        weight:weight*camera.opacity*pose.opacity,point:[u+x,v+y]});
    }
  }
  return entry;
}

function impactSettings({width,height},value){
  if(value===undefined||value===false)return;
  const options=value===true?{}:value;
  fieldsOnly(options,['supersample','transparent']);
  const {supersample=1,transparent=false}=options;
  if(typeof transparent!=='boolean')throw Error('impact.transparent 需要布尔值');
  sampleSize(width,height,supersample);
  return {supersample,transparent};
}

// A rectangle is only a candidate. Transparent pixels, masks and actors
// covering each other require a drawing-level hit test on the posed model.
export function scenePick(film,request){
  fieldsOnly(request,['frame','at','time','pixels','points','limit','cursor','hit','detail','impact']);
  const {limit=4,cursor=0,hit=false}=request;
  if(!Number.isSafeInteger(limit)||limit<1||limit>8||!Number.isSafeInteger(cursor)||cursor<0)
    throw Error('每点 limit 为 1 到 8，cursor 为从 0 开始的整数');
  if(typeof hit!=='boolean')throw Error('hit 需要布尔值');
  if(request.detail!==undefined&&request.detail!=='table')throw Error('pick.detail 只接受 table');
  const impact=impactSettings(film,request.impact);
  const absolute=filmFrame(film,request),where=locate(film,absolute);
  const samples=positions(film,request);
  const passes=passesAt(where,film.width).reverse().map(pass=>collect(film,pass,samples,request));
  for(const sample of samples)if(sample.total>cursor+limit)sample.next=cursor+limit;
  return {geometry:true,absolute,at:absolute/film.fps,transition:where.blend?.kind,passes,samples,...impact&&{impact}};
}

// One instance has one clock and transform at a given film frame. Share
// only that metadata. Keep point coordinates and hit records lossless.
export function scenePickTable({samples,...focus}){
  const actors=[],indices=new Map();
  const pickCols=['ref','point',...focus.hit?['hit']:[],...focus.impact?['delta']:[]];
  const cols=['point','stage','state','total','next','picks',...focus.impact?['rgba']:[]];
  const rows=samples.map(({point,stage,state,total,next,candidates,rgba})=>{
    const picks=candidates.map(({point,hit,delta,...instance})=>{
      const key=instance.shot+'/'+instance.actor;
      if(!indices.has(key))indices.set(key,actors.push(instance)-1);
      return [indices.get(key),point,...focus.hit?[hit]:[],...focus.impact?[delta]:[]];
    });
    return [point,stage,state,total,next??null,picks,...focus.impact?[rgba]:[]];
  });
  return {...focus,actors,pickCols,cols,rows};
}
