import {checkLayer} from './motion-layer-check.mjs';
import {checkCaptions} from './scene-captions.mjs';
import {totalFrames,checkTransitions} from './scene-sequence.mjs';
export {totalFrames,shotStart,locate} from './scene-sequence.mjs';
import {runtimeModel} from './web-runtime.mjs';
import {curveValid,trackSegment} from './value-curve.mjs';
import {validateView} from './project-settings.mjs';
import {resourceWav} from './performance-wav.mjs';

export const sceneFormat='svg-live2d.scene';

export function frameRate(value){
  const s=String(value).trim();
  const pair=s.match(/^(\d+)\s*\/\s*(\d+)$/);
  const fps=pair?Number(pair[1])/Number(pair[2]):/^\d+(?:\.\d+)?$/.test(s)?Number(s):NaN;
  if(!(fps>=1&&fps<=240))throw Error('帧率需在 1 到 240 之间，可填 24、29.97 或 30000/1001');
  return fps;
}
export function rateLabel(fps){
  const n=Math.round(fps*1001);
  return !Number.isInteger(fps)&&fps===n/1001?n+'/1001':String(fps);
}
export function cameraCenter(film){
  return {x:film.width/2,y:film.height/2,scale:1,angle:0,opacity:1};
}
export function newShot(film,name,frames=Math.round(4*film.fps)){
  return {name,frames,background:'',camera:[[0,cameraCenter(film),'smooth']],actors:[],audio:[]};
}
export function newActor(film,shot,id){
  const model=film.models.find(r=>r.id===id)?.model;
  if(!model)throw Error(id?'缺少角色模型 '+id:'请先加入一个角色工程');
  const scale=Math.min(film.width/model.view[2],film.height/model.view[3])*.88;
  return {model:id,name:model.title,clip:'',start:0,end:shot.frames,offset:0,rate:1,volume:1,mirror:false,
    loop:model.animation.loop!==false,keys:[[0,{...cameraCenter(film),scale},'smooth']]};
}

export function newFilm(model,{width=1280,height=720,fps=24}={}){
  fps=frameRate(fps);
  const film={format:sceneFormat,version:1,title:model?.title??'新影片',width,height,fps,models:[],shots:[],groups:[],sounds:[],music:[]};
  const shot=newShot(film,'第一幕',model?Math.max(1,Math.round(model.animation.duration*fps)):undefined);
  film.shots.push(shot);
  if(model){
    film.models.push({id:'m1',model:runtimeModel(model)});
    shot.actors.push(newActor(film,shot,'m1'));
  }
  return film;
}

export function transformAt(keys,frame){
  const [a,b,u]=trackSegment(keys,frame),v=keys[a][1],w=keys[b][1];
  if(a===b||!u)return {...v};
  const out={};
  for(const key of ['x','y','angle','scale','opacity'])out[key]=v[key]+u*(w[key]-v[key]);
  out.opacity=Math.max(0,Math.min(1,out.opacity));out.scale=Math.max(.0001,out.scale);
  return out;
}

export function overlayTiming(animation,actor,clip){
  const settings=actor.clip===clip.id&&actor.overlay||{};
  const {start=actor.offset,end=animation.duration,offset=0,rate=1,weight=1,loop=false,
    fadeIn=clip.mix?.fadeIn??0,fadeOut=clip.mix?.fadeOut??0}=settings;
  return {start,end,offset,rate,weight,loop,fadeIn,fadeOut};
}

// Replace the selected clip's scheduling on this instance only. Otherwise
// the recording, including any audio, would run twice.
function overlaid(model,actor,clip){
  const {animation}=model;
  if(!actor.overlay||typeof actor.overlay!=='object'||Array.isArray(actor.overlay))
    throw Error('叠加动作需要指定混合设置');
  const layers=(animation.layers??[]).filter(l=>l.clip!==clip.id);
  let id='scene';
  while(layers.some(l=>l.id===id))id+='_';
  const timing=overlayTiming(animation,actor,clip);
  const layer={id,clip:clip.id,enabled:true,mode:'override',...timing};
  if(actor.overlay.drivePendulums!==undefined)layer.drivePendulums=actor.overlay.drivePendulums;
  checkLayer(layer,[clip],animation.duration);
  return {...model,animation:{...animation,loop:actor.loop,layers:[...layers,layer]}};
}

// Keep the model and its bindings shared. Standalone clips retain their own timeline.
export function actorModel(film,actor){
  const m=film.models.find(r=>r.id===actor.model)?.model;
  if(!m)throw Error('缺少角色模型 '+actor.model);
  if(!actor.clip){
    if(actor.overlay!==undefined)throw Error('叠加需要选择动作片段');
    return m;
  }
  const c=m.animation.clips?.find(c=>c.id===actor.clip);
  if(!c)throw Error(m.title+' 缺少动作 '+actor.clip);
  if(actor.overlay!==undefined)return overlaid(m,actor,c);
  const layer={id:'scene',clip:c.id,enabled:true,start:0,end:c.duration,offset:0,rate:1,weight:1,
    mode:'override',loop:false,fadeIn:c.mix?.fadeIn??0,fadeOut:c.mix?.fadeOut??0};
  const animation={duration:c.duration,loop:actor.loop,tracks:{},clips:m.animation.clips,layers:[layer]};
  return {...m,animation};
}

function wholeLap(time,duration,clock){
  const lap=time/duration,nearest=Math.round(lap);
  // Keep the original outer limit. Inside it allow rounding of the sampled
  // clock and rate, not a fixed fraction of every clip, including near zero.
  return Math.abs(lap-nearest)<1e-10&&
    Math.abs(time-nearest*duration)<=2*Number.EPSILON*Math.max(time,clock);
}

export function actorTime(actor,seconds,duration,absolute=seconds){
  const elapsed=seconds*actor.rate,t=actor.offset+elapsed;
  if(!actor.loop)return Math.min(duration,t);
  // At a whole lap, subtracting the duration can move the exact offset
  // just before an overlay's start. Preserve the original phase.
  const clock=absolute*actor.rate;
  if(wholeLap(elapsed,duration,clock))return actor.offset;
  return wholeLap(t,duration,clock)?0:t%duration;
}

const inRange=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
const integer=(x,min,max)=>Number.isInteger(x)&&inRange(x,min,max);
function ids(rows,label){
  const seen=new Set();
  for(const r of rows){
    if(typeof r.id!=='string'||!r.id.trim()||seen.has(r.id))throw Error(label+' ID 为空或重复');
    seen.add(r.id);
  }
  return seen;
}
export function checkTransformKeys(keys,frames){
  let last=-1;
  if(!keys?.length)throw Error('至少保留一个变换键');
  for(const [t,v,curve] of keys){
    if(!integer(t,last+1,frames-1)||!curveValid(curve)||![v.x,v.y,v.angle].every(Number.isFinite)||
      !inRange(v.scale,.0001,1000)||!inRange(v.opacity,0,1))throw Error('变换键的帧号、位置、缩放或透明度无效');
    last=t;
  }
}

function timing(item,frames){
  if(!integer(item.start,0,frames-1)||!integer(item.end,item.start+1,frames))throw Error('入点与出点应在有效帧范围内，出点不计入片段');
  if(!inRange(item.offset,0,Number.MAX_SAFE_INTEGER)||!inRange(item.rate,.01,100)||!inRange(item.volume,0,8)||typeof item.loop!=='boolean')
    throw Error('偏移、速度、音量或循环选项无效');
}

export function checkActor(film,shot,actor){
  timing(actor,shot.frames);checkTransformKeys(actor.keys,actor.end-actor.start);
  const model=actorModel(film,actor);
  if(actor.offset>=model.animation.duration)throw Error(actor.name+' 的起播偏移超出所选动作');
}

export function newSoundCue(sound,start,limit,fps){
  const end=Math.min(limit,start+Math.ceil(resourceWav(sound).duration*fps));
  return {sound:sound.id,start,end,offset:0,volume:1,rate:1,pan:0,loop:false,fadeIn:0,fadeOut:0};
}

export function checkSoundCue(cue,wav,limit){
  timing(cue,limit);
  if(!wav)throw Error('找不到声音 '+cue.sound);
  if(cue.offset>=wav.duration)throw Error('声音偏移不能超过原始录音');
  if(!inRange(cue.pan,-1,1)||![cue.fadeIn,cue.fadeOut].every(d=>inRange(d,0,limit)))throw Error('声像或淡变帧数无效');
}
function checkAudio(cues,sounds,limit){
  for(const cue of cues)checkSoundCue(cue,sounds.get(cue.sound),limit);
}

export function checkFilm(film){
  if(film.format!==sceneFormat||film.version!==1||!film.shots?.length)throw Error('需要至少一幕的 Studio 影片工程');
  const {width,height,fps}=film;
  if(!integer(width,1,16384)||!integer(height,1,16384)||width*height>2**26||!inRange(fps,1,240))throw Error('画幅或帧率无效，使用 1–240 帧/秒');
  ids(film.models,'角色');
  const groups=ids(film.groups,'背景组');
  ids(film.sounds,'声音');
  const sounds=new Map(film.sounds.map(s=>[s.id,resourceWav(s)]));
  for(const r of film.models){runtimeModel(r.model);validateView(r.model.view);}
  for(const g of film.groups){
    if(!/^#[a-f0-9]{6}$/i.test(g.color))throw Error('背景底色无效');
    for(const p of g.layers){
      const valid=p.art?['sky','hills','bank'].includes(p.art):/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(p.url);
      if(!valid||!inRange(p.opacity,0,1)||
        !inRange(p.depth,0,1)||!inRange(p.scale,.001,100)||![p.x,p.y].every(Number.isFinite))throw Error('背景需要内嵌 PNG、JPEG、WebP 和有效的层属性');
    }
  }
  for(const shot of film.shots){
    if(!integer(shot.frames,1,Number.MAX_SAFE_INTEGER)||!shot.name?.trim())throw Error('请填写幕名与正整数帧数');
    if(shot.background&&!groups.has(shot.background))throw Error('找不到背景组');
    checkTransformKeys(shot.camera,shot.frames);
    for(const a of shot.actors)checkActor(film,shot,a);
    checkAudio(shot.audio,sounds,shot.frames);
  }
  checkTransitions(film.shots);
  checkCaptions(film);
  checkAudio(film.music,sounds,totalFrames(film));return film;
}
