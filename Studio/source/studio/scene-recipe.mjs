import {resourceWav} from './performance-wav.mjs';
import {checkCaptionTrack} from './scene-captions.mjs';
import {actorModel,newFilm,newShot,newActor,newSoundCue,checkSoundCue,checkFilm,checkActor,checkTransformKeys,totalFrames,shotStart} from './scene-model.mjs';
import {entryOnTurn} from './motion-layer-check.mjs';
import {changeCanvas,resizeShot,setTransition,writeKey,removeKey} from './scene-edit.mjs';

const coordinates=['x','y','angle','scale','opacity'];
const keyFields=['frame','curve',...coordinates];
export const cueFields=['sound','start','end','offset','volume','rate','pan','loop','fadeIn','fadeOut'];
const timing=['name','clip','offset','start','end','volume','loop','rate','mirror'];
const actorFields=[...timing,'overlay','keys',...keyFields];

export function atField(where,fn){
  try{return fn();}
  catch(e){
    const error=Error(where+' · '+e.message);
    error.at=e.at?where+'.'+e.at:where;
    if(e.hint)error.hint=e.hint;
    throw error;
  }
}
export function requireList(value,name){
  if(!Array.isArray(value))throw Object.assign(Error(name+' 需要列表'),{at:name});
  return value;
}
export function fieldsOnly(row,names){
  if(!row||Array.isArray(row)||typeof row!=='object')throw Error('需要对象');
  const extra=Object.keys(row).find(k=>!names.includes(k));
  if(extra!==undefined)throw Error('未知字段 '+extra);
}
export function sceneIndex(items,ref,kind){
  if(Number.isInteger(ref)&&items[ref])return ref;
  const hits=typeof ref==='string'?items.flatMap((row,i)=>row.name===ref||row.model===ref||row.sound===ref?[i]:[]):[];
  if(hits.length===1)return hits[0];
  if(hits.length>1)throw Error(kind+' '+ref+' 有多个匹配，请使用从 0 开始的序号');
  throw Error('未找到'+kind+' '+String(ref));
}

function transform(keys,row,length,remove=false){
  const {frame=0,curve}=row;
  if(!Number.isInteger(frame)||frame<0||frame>=length)throw Error('frame 需要 0 至 '+(length-1)+' 的局部帧号');
  if(remove){
    if(!Object.hasOwn(row,'frame'))throw Error('删除变换键需要 frame');
    removeKey(keys,frame);
  }else{
    const patch=Object.fromEntries(coordinates.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));
    const existing=keys.find(k=>k[0]===frame);
    writeKey(keys,frame,patch,curve??existing?.[2]);
  }
  checkTransformKeys(keys,length);
}
function keyList(keys,list,length,label='keys'){
  for(const [i,row] of (Array.isArray(list)?list:[list]).entries())atField(label+'['+i+']',()=>{
    fieldsOnly(row,keyFields);transform(keys,row,length);
  });
}
function configureActor(film,shot,actor,patch){
  if((Object.hasOwn(patch,'clip')&&patch.clip!==actor.clip)||patch.overlay===null)delete actor.overlay;
  for(const key of timing)if(Object.hasOwn(patch,key))actor[key]=patch[key];
  if(patch.overlay!==undefined&&patch.overlay!==null){
    fieldsOnly(patch.overlay,['start','end','offset','rate','weight','loop','fadeIn','fadeOut','drivePendulums']);
    const entry=patch.overlay.rate===undefined?{}:entryOnTurn(patch.overlay.rate,
      actorModel(film,{...actor,overlay:undefined}).animation.duration,actor.overlay);
    actor.overlay={...actor.overlay,...entry,...patch.overlay};
    if(actor.overlay.drivePendulums===true)delete actor.overlay.drivePendulums;
  }
  const length=actor.end-actor.start;
  if(patch.remove||keyFields.some(k=>Object.hasOwn(patch,k)))transform(actor.keys,patch,length,patch.remove);
  if(patch.keys!==undefined)keyList(actor.keys,patch.keys,length);
  checkActor(film,shot,actor);
}

function cues(film,list,limit,label='audio'){
  return requireList(list,label).map((value,i)=>atField(label+'['+i+']',()=>{
    const cue=typeof value==='string'?{sound:value}:value;
    fieldsOnly(cue,cueFields);
    const sound=film.sounds.find(s=>s.id===cue.sound);
    if(!sound)throw Error('未找到声音 '+cue.sound);
    return {...newSoundCue(sound,cue.start??0,limit,film.fps),...cue};
  }));
}
export function sceneTrack(film,shot,kind='cue'){
  const index=shot===undefined?undefined:sceneIndex(film.shots,shot,'幕');
  const item=index===undefined?film:film.shots[index];
  const list=kind==='caption'?item.captions??[]:index===undefined?film.music:item.audio;
  if(index===undefined)return {base:0,limit:totalFrames(film),list};
  return {shot:index,base:shotStart(film,index),limit:item.frames,list};
}

function editTimed(film,row){
  const caption=row.caption!==undefined,kind=caption?'caption':'cue';
  const {list,limit}=sceneTrack(film,row.shot,kind);
  const index=sceneIndex(list,row[kind],caption?'字幕':'声音'),cue=list[index];
  if(row.remove){
    fieldsOnly(row,['shot',kind,'remove']);
    list.splice(index,1);return;
  }
  const fields=caption?['start','end','text']:cueFields;
  fieldsOnly(row,['shot',kind,'remove','shift',...fields]);
  if(row.shift!==undefined){
    if(!Number.isSafeInteger(row.shift)||row.start!==undefined||row.end!==undefined)
      throw Error('shift 是整帧偏移，不能同时指定 start 或 end');
    cue.start+=row.shift;cue.end+=row.shift;
  }
  for(const key of fields)if(Object.hasOwn(row,key))cue[key]=row[key];
  if(caption)return checkCaptionTrack(list,limit,'选中轨道');
  const source=film.sounds.find(s=>s.id===cue.sound);
  checkSoundCue(cue,source&&resourceWav(source),limit);
}

function addShot(film,spec){
  fieldsOnly(spec,['name','frames','background','transition','actors','camera','captions','audio']);
  const shot=newShot(film,spec.name??'第 '+(film.shots.length+1)+' 幕',spec.frames);
  if(spec.background!==undefined)shot.background=spec.background;
  if(spec.transition)shot.transition=spec.transition;
  if(spec.camera!==undefined)keyList(shot.camera,spec.camera,shot.frames,'camera');
  if(spec.captions!==undefined)shot.captions=spec.captions;
  if(spec.audio!==undefined)shot.audio=cues(film,spec.audio,shot.frames);
  for(const [i,value] of requireList(spec.actors??[],'actors').entries())atField('actors['+i+']',()=>{
    const row=typeof value==='string'?{model:value}:value;
    fieldsOnly(row,['model',...actorFields]);
    if(!row.model)throw Error('每个角色需要 model 指向已有的模型 ID');
    const actor=newActor(film,shot,row.model);
    configureActor(film,shot,actor,row);
    shot.actors.push(actor);
  });
  film.shots.push(shot);
}

function edit(film,row,editActor){
  if(row.fork!==undefined||row.do!==undefined||row.resume!==undefined||row.instance!==undefined){
    fieldsOnly(row,row.instance===undefined?['shot','actor','model','fork','resume','do']:['shot','actor','fork','instance']);
    if(row.instance!==undefined&&row.fork===undefined)throw Error('回装单次出场请用 fork 指定全新的模型 ID');
    if(row.shot===undefined||row.actor===undefined)throw Error('编辑角色请明确指定 shot、actor');
    if(!editActor)throw Error('请用 scene-plan 编辑角色副本');
    const shot=sceneIndex(film.shots,row.shot,'幕');
    return editActor(film,shot,sceneIndex(film.shots[shot].actors,row.actor,'角色'),row);
  }
  if(row.remove!==undefined&&typeof row.remove!=='boolean')throw Error('remove 需要布尔值');
  if(row.cue!==undefined||row.caption!==undefined)return editTimed(film,row);
  if(row.remove&&['keys','curve',...coordinates].some(k=>Object.hasOwn(row,k)))throw Error('remove 不能与写入变换键同时使用');
  const i=sceneIndex(film.shots,row.shot,'幕'),shot=film.shots[i];
  if(row.actor!==undefined){
    fieldsOnly(row,['shot','actor','remove',...actorFields]);
    const a=shot.actors[sceneIndex(shot.actors,row.actor,'角色')];
    configureActor(film,shot,a,row);
    return;
  }
  fieldsOnly(row,['shot','frames','name','transition','background','audio','captions','remove',...keyFields]);
  if(row.frames!==undefined)resizeShot(film,i,row.frames);
  if(row.transition!==undefined)setTransition(film,i,row.transition?.kind??'cut',row.transition?.frames);
  for(const k of ['name','background','captions'])if(Object.hasOwn(row,k))shot[k]=row[k];
  if(row.audio!==undefined)shot.audio=cues(film,row.audio,shot.frames);
  if(row.remove||keyFields.some(k=>Object.hasOwn(row,k)))transform(shot.camera,row,shot.frames,row.remove);
}

// Existing documents are loaded afresh by the caller. All changes remain in
// memory until every reference, motion layer and overlap passes validation.
export function composeScene(plan,source,loadAssets,editActor){
  fieldsOnly(plan,['source','title','width','height','fps','models','groups','sounds','shots','edits','music','captions','captionStyle','focus']);
  const film=source??newFilm(null,plan);
  if(!source)film.shots=[];
  else if(['width','height','fps'].some(k=>Object.hasOwn(plan,k)))
    changeCanvas(film,plan.width??film.width,plan.height??film.height,plan.fps??film.fps);
  for(const k of ['title','captions','captionStyle'])if(Object.hasOwn(plan,k))film[k]=plan[k];
  loadAssets(film,plan);
  for(const [i,spec] of requireList(plan.shots??[],'shots').entries())atField('shots['+i+']',()=>addShot(film,spec));
  // Use the edited timeline length for default music ends, unless an earlier edit needs the new cues.
  let pending=plan.music;
  function placeMusic(){
    if(pending===undefined)return;
    film.music=cues(film,pending,totalFrames(film),'music');pending=undefined;
  }
  for(const [i,row] of requireList(plan.edits??[],'edits').entries()){
    if(row?.cue!==undefined&&row.shot===undefined)placeMusic();
    atField('edits['+i+']',()=>edit(film,row,editActor));
  }
  placeMusic();
  return checkFilm(film);
}
