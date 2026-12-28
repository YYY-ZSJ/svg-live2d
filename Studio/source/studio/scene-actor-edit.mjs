import {isDeepStrictEqual} from 'node:util';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {runtimeModel} from './web-runtime.mjs';
import {actorModel,checkActor,shotStart} from './scene-model.mjs';
import {atField} from './scene-recipe.mjs';
import {audioClip} from './performance-wav.mjs';
import {reviewModelIdentity} from './review-clock.mjs';
import {digestText} from './resource-digest.mjs';

// A saved movie retains model revisions, but not the editor undo stack.
function openProject(model){
  return documentSession({...model,revision:model.revision??0,history:{cursor:0,entries:[]}});
}

export function actorProject(film,id){
  return openProject(film.models.find(r=>r.id===id).model);
}

function originOf(film,shot,actor){
  const scene=film.shots[shot],entry=scene.actors[actor];
  const {model}=film.models.find(r=>r.id===entry.model);
  const placement=digestText(JSON.stringify([film.fps,shotStart(film,shot),scene.frames,entry]));
  return {shot,actor,model:entry.model,revision:model.revision??0,identity:reviewModelIdentity(model),placement};
}

export function instanceProject(film,focus){
  if(focus?.actor===undefined||!Number.isFinite(focus.time))throw Error('请用 focus 指定一幕中的演员和画面');
  const actor=film.shots[focus.shot].actors[focus.actor];
  const {model}=openProject(actorModel(film,actor));
  model.workspace={time:focus.time,mode:'animation',playing:false,sceneInstance:originOf(film,focus.shot,focus.actor)};
  return model;
}

// Keep the exact audio source and schedule without rendering the full soundtrack.
export function actorVoices({animation,resources}){
  const rows=[];
  for(const layer of animation.layers??[]){
    const clip=animation.clips.find(c=>c.id===layer.clip);
    if(audioClip(clip))rows.push([layer,clip.duration,clip.mix,clip.performance,resources?.[clip.performance.uri]?.data]);
  }
  return rows;
}

function checkInstance(current,project){
  if(!isDeepStrictEqual(current.view,project.view)||current.animation.duration!==project.animation.duration)
    throw Error('回装需保持角色画幅和动作总时长');
  if(!isDeepStrictEqual(actorVoices(current),actorVoices(project)))throw Error('回装需保持角色原声和声音层编排');
}

function reinsert(film,shot,actor,input){
  const origin=originOf(film,shot,actor);
  if(!isDeepStrictEqual(input?.workspace?.sceneInstance,origin))
    throw Error('原演员、模型或出场编排不一致，请从当前幕重新提取 --instance');
  const current=actorModel(film,film.shots[shot].actors[actor]);
  const {workspace,...project}=documentSession(input).model;
  checkInstance(current,project);
  return {project,base:origin.revision,instance:true};
}

function resumeProject(entry,previous){
  if(!isDeepStrictEqual(runtimeModel(previous),runtimeModel(entry.model)))
    throw Error('角色工程与影片当前模型不一致，请核对版本和内容');
  return documentSession(previous);
}

function revise(film,entry,actor,{do:request,fork},previous){
  if(!request||typeof request!=='object'||Array.isArray(request))throw Error('需要内嵌角色 do 请求');
  // Repair anchors and expectations must sample the same layers as this appearance.
  const instance=!!actor.clip&&request.performance?.repair!==undefined;
  if(instance&&(fork===undefined||previous!==undefined))
    throw Object.assign(Error('选片或叠加返修请单独用新 fork，保留库稿和原历史，不传 resume'),{at:'do.performance.repair'});
  const current=instance?actorModel(film,actor):entry.model;
  const session=previous===undefined?openProject(current):atField('resume',()=>resumeProject(entry,previous));
  const {draft,result}=atField('do',()=>prepareEdit(session,request));
  if(!result.changed)throw Error('do 未产生角色修改');
  if(instance)checkInstance(current,draft.model);
  return {project:draft.model,base:result.base,commands:result.commands,...instance&&{instance:true}};
}

export function editActor(film,shot,actor,spec,previous){
  const scene=film.shots[shot],instance=scene.actors[actor],from=instance.model;
  const {fork,model}=spec,id=fork??from;
  if(fork!==undefined){
    if(typeof fork!=='string'||!fork.trim()||film.models.some(r=>r.id===fork))
      throw Error('fork 需要全新的模型 ID，已有模型不能覆盖');
  }else{
    if(model===undefined)throw Error('返修请给当前 model，或用 fork 指定全新的模型 ID');
    if(film.shots.some(s=>s.actors.some(a=>a!==instance&&a.model===from)))
      throw Error('共用角色请用 fork 指定全新的模型 ID，以免影响其他出场');
  }
  if(model!==undefined&&model!==from)throw Error('演员当前使用模型 '+from+'，与指定的 '+model+' 不符');
  const origin=film.models.find(r=>r.id===from);
  const {project,...change}=spec.instance===undefined?revise(film,origin,instance,spec,previous):
    atField('instance',()=>reinsert(film,shot,actor,previous));
  const next=runtimeModel(project);
  const omitted=Object.keys(project).filter(k=>k!=='history'&&!Object.hasOwn(next,k));
  if(omitted.length)throw Error('影片模型不能保存 '+omitted.join('、')+'，请先用 --model 提取角色单独编辑');
  const entry={id,model:next};
  const models=fork?[...film.models,entry]:film.models.map(r=>r===origin?entry:r);
  const target={...instance,model:id};
  // The extracted master already includes this appearance's clip or overlay.
  if(change.instance){target.clip='';delete target.overlay;}
  checkActor({...film,models},scene,target);
  film.models=models;
  scene.actors[actor]=target;
  return {project,info:{shot,actor,from,model:id,revision:next.revision,...change}};
}
