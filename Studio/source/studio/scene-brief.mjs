import {actorModel,actorTime,locate,shotStart,totalFrames,transformAt} from './scene-model.mjs';
import {sampleMotion} from './motion-runtime.mjs';
import {actorClock,scenePick} from './scene-pick.mjs';
import {findScene,captionDetail} from './scene-search.mjs';
import {atField,fieldsOnly,sceneIndex} from './scene-recipe.mjs';

const previewRows=8;
function focusShot(film,{shot,absolute,frame}){
  if(absolute===undefined){
    const index=sceneIndex(film.shots,shot,'幕');
    return {index,start:shotStart(film,index)};
  }
  if(frame!==undefined)throw Error('absolute 影片帧和 frame 局部帧只能指定一个');
  if(!Number.isSafeInteger(absolute)||absolute<0)throw Error('absolute 需要非负整数帧号');
  const chosen=shot===undefined?undefined:sceneIndex(film.shots,shot,'幕');
  const at=locate(film,absolute,chosen);
  if(at.blend&&chosen===undefined)
    throw Error('转场重叠，请用 shot 指定 '+at.blend.previous.index+' 或 '+at.blend.current.index);
  if(chosen!==undefined&&chosen!==at.index)throw Error('absolute 不在指定幕内');
  return at;
}

function detail(film,focus){
  if(focus?.pick!==undefined){
    fieldsOnly(focus,['pick']);
    return atField('pick',()=>scenePick(film,focus.pick));
  }
  if(focus?.find!==undefined)return findScene(film,focus);
  if(focus?.caption!==undefined)return captionDetail(film,focus);
  fieldsOnly(focus,['shot','actor','frame','absolute','parameters']);
  const {absolute,frame:local=0,parameters=[]}=focus;
  const {index,start}=focusShot(film,focus),shot=film.shots[index];
  const id=focus.actor===undefined?undefined:sceneIndex(shot.actors,focus.actor,'角色');
  const actor=shot.actors[id];
  const first=start+(actor?.start??0);
  const length=actor?actor.end-actor.start:shot.frames;
  const frame=absolute===undefined?local:absolute-first;
  if(!Number.isInteger(frame)||frame<0||frame>=length){
    if(absolute!==undefined)throw Error('演员出场范围为影片帧 '+first+' 至 '+(first+length-1));
    throw Error('frame 需要 0 至 '+(length-1)+' 的局部帧号');
  }
  const keys=actor?.keys??shot.camera;
  const value={shot:index,frame,absolute:first+frame,
    keys:keys.length,transform:transformAt(keys,frame)};
  if(!Array.isArray(parameters)||parameters.length&&!actor)throw Error('参数采样需要指定角色和 parameters 列表');
  if(!actor)return value;
  const m=actorModel(film,actor),seconds=frame/film.fps;
  const clock=absolute===undefined?{time:actorTime(actor,seconds,m.animation.duration)}:actorClock(actor,m.animation,seconds);
  Object.assign(value,{actor:id,model:actor.model,revision:m.revision??0,clip:actor.clip,...clock,overlay:actor.overlay});
  if(parameters.length){
    const pose=sampleMotion(m,clock.time);
    value.parameters=Object.fromEntries(parameters.map(name=>{
      if(!Object.hasOwn(m.rig.parameters,name))throw Error('找不到参数 '+name);
      return [name,pose[name]??m.rig.parameters[name].default??0];
    }));
  }
  return value;
}

export function sceneSummary(film){
  const {title,width,height,fps,models,shots}=film;
  return {title,width,height,fps,frames:totalFrames(film),shots:shots.length,models:models.length};
}

export function sceneBrief(film,focus){
  const {models,shots,music}=film,brief=sceneSummary(film);
  if(focus!==undefined)brief.focus=atField('focus',()=>detail(film,focus));
  else{
    if(models.length>previewRows||shots.length>previewRows||models.some(m=>m.model.animation.clips?.length>previewRows)||
      music.length>previewRows||shots.some(s=>s.actors.length>previewRows||s.audio.length>previewRows))brief.truncated=true;
    const sounds=list=>list.slice(0,previewRows).map(c=>c.sound);
    if(music.length)brief.music=sounds(music);
    brief.clips=Object.fromEntries(models.slice(0,previewRows).map(({id,model})=>
      [id,(model.animation.clips??[]).slice(0,previewRows).map(c=>c.id)]));
    brief.timeline=shots.slice(0,previewRows).map((s,i)=>({name:s.name,start:shotStart(film,i),frames:s.frames,
      actors:s.actors.slice(0,previewRows).map(a=>a.model),...s.audio.length>0&&{audio:sounds(s.audio)}}));
  }
  return brief;
}
