import {bindParameterTracks} from './parameter-cycle.mjs';
import {motionRecorder} from './motion-recorder.mjs';
import {boneReport} from './bone-projection.mjs';
import {checkedPose} from './document-read.mjs';
import {bindSliders} from './animation-slider.mjs';
import {mountDrawing} from './runtime.mjs';
import {sampleAuthoredMotion,playbackTime,poseEvaluator,pendulumSource} from './motion-runtime.mjs';
import {motionEventsBetween} from './motion-events.mjs';
import {playbackQueue} from './playback-queue.mjs';
import {runtimeInputs} from './runtime-inputs.mjs';
import {bindSlots,checkOutfits} from './modeling-outfits.mjs';
import {outfitActivation,outfitPreview,outfitStack} from './outfit-activation.mjs';
import {sourceGuides} from './skeleton-path-source.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {physicsTimeline} from './dynamics.mjs';
import {propertySampler} from './property-sampler.mjs';
import {bindAttachments} from './modeling-attachments.mjs';
import {attachmentQueries} from './runtime-queries.mjs';

function freeze(value){
  if(!value||typeof value!=='object'||Object.isFrozen(value))return value;
  Object.freeze(value);Object.values(value).forEach(freeze);return value;
}
export function runtimeModel(project){
  const {format,version,title,view,source,rig,animation,resources,pose,revision}=project;
  if(format!=='svg-live2d.studio'||![1,2].includes(version)||!source?.svg||!rig?.parameters||!(animation?.duration>0))
    throw Error('不支持的 Studio 资源版本或无效模型');
  return {format,version:2,title,view,source,rig,animation,resources,pose,revision};
}
// Only loaded models are deeply frozen. Share their sampling plans, never a
// mutable pose or cursor, across independent playback clocks.
const masterTracks=new WeakMap();
export function loadModel(project){
  const data=typeof project==='string'?JSON.parse(project):project;
  const model=freeze(structuredClone(runtimeModel(data)));
  masterTracks.set(model,bindParameterTracks(model));
  return model;
}

// Headless actors resolve rigid path guides from the same original SVG as workers.
function headless(model){
  const rig=model.rig,properties=propertySampler(model),solve=animatedSkeleton(model,sourceGuides(model)),slots=bindSlots(rig);
  const attachments=bindAttachments(rig,null,model.source.svg),evaluate=poseEvaluator(model),sliders=bindSliders(model);
  const dynamics=rig.physics?.length?physicsTimeline(model):null;
  return {draw(values,context){
    const pose=evaluate(values,context),frame=sliders(pose,context);
    const p=properties(context.time,frame.live),s=solve(pose,p,frame);
    const active=slots(pose,p.slots,context.time,p.tints);
    const {slotTints}=active;
    return {pose,...dynamics&&{physics:dynamics.sample(pose,frame)},modeling:{
      properties:p,...frame.sliders&&{sliders:frame.sliders},activeBones:[...s.activeBones],...boneReport(s),
      ik:s.ik,constraintError:s.errors,paths:s.paths,slots:active.slots,slotDetails:active.slotDetails,
      outfitStack:active.outfitStack,...slotTints!==undefined&&{slotTints},
      attachments:attachments(s,active.slots,p.bounds,p.orders,pose)}};
  }};
}

export function createInstance(model,{host,onEvent=()=>{},pixelRatio,renderer,physicsClock='live'}={}){
  if(!Object.isFrozen(model))throw Error('请先 loadModel');
  if(!['live','timeline'].includes(physicsClock))throw Error('物理时钟需要 live 或 timeline');
  const clock={animation:{...model.animation,loop:model.animation.loop??true}};
  let elapsed=0,cursor=0,time=0,report,recording,disposed=false,entered=false;
  const messages=[],queue=playbackQueue(model.animation.clips,e=>messages.push(e));
  const inputs=runtimeInputs(model.rig.parameters),master=masterTracks.get(model);
  const source=pendulumSource(model);
  // A smoothed live input starts at its own layer stack's current value.
  const driveInputs=source===model?null:runtimeInputs(model.rig.parameters);
  const inertia={bones:new Map(),pendulums:new Map()};
  let requested=model.rig.outfitStack??[],worn=outfitStack(model.rig);
  const wrapper=host?.ownerDocument.createElement('div'),stage=wrapper?.attachShadow({mode:'open'});
  if(wrapper){
    wrapper.style.cssText='width:100%;height:100%;min-width:0;min-height:0;contain:layout style';
    host.append(wrapper);
  }
  const mount=renderer??(source=>stage?mountDrawing(stage,source,{pixelRatio}):headless(source));
  let drawing;
  function alive(){if(disposed)throw Error('角色实例已释放');}
  function render(dt,resetPhysics=false,warmupSeconds){
    const live=queue.layers();
    const pose=inputs.apply(sampleAuthoredMotion(model,time,live,master),dt);
    const delta=physicsClock==='timeline'&&warmupSeconds===undefined?undefined:dt;
    const context={time,animation:true,live,delta,resetPhysics,warmupSeconds,inertia};
    if(driveInputs)context.pendulumPose=driveInputs.apply(sampleAuthoredMotion(source,time,live,master),dt);
    report=drawing.draw(pose,context);
    recording?.capture(elapsed,report);
    return report;
  }
  function flush(){for(const event of messages.splice(0))onEvent(event);}
  function update(dt){
    alive();
    if(!Number.isFinite(dt)||dt<0)throw Error('步长需要非负秒数');
    const next=cursor+dt;
    for(const event of motionEventsBetween(clock,cursor,next,{includeStart:!entered}))messages.push({...event,type:'event'});
    queue.advance(dt);elapsed+=dt;cursor=next;entered=true;
    if(dt>0)time=playbackTime(clock,cursor).time;
    render(dt);flush();return report;
  }
  function seek(seconds){
    alive();
    if(!Number.isFinite(seconds)||seconds<0||seconds>model.animation.duration)throw Error('请在主轴时长内定位');
    if(recording?.length&&seconds<elapsed)throw Error('回跳前请先结束录制，避免时间戳倒退');
    queue.reset();messages.length=0;inputs.reset();driveInputs?.reset();
    inertia.bones.clear();inertia.pendulums.clear();
    cursor=time=elapsed=seconds;entered=seconds>0;
    return render(0);
  }
  function setLoop(enabled){
    alive();
    if(typeof enabled!=='boolean')throw Error('循环开关需要布尔值');
    if(enabled!==clock.animation.loop){
      clock.animation.loop=enabled;cursor=time;
    }
  }
  function wear(ids){
    alive();
    if(!Array.isArray(ids))throw Error('套装穿戴顺序需要数组');
    const rig={...model.rig,outfitStack:[...ids]};
    checkOutfits(rig);
    const next=outfitStack(rig);
    if(next.length===worn.length&&next.every((id,i)=>worn[i]===id)){
      requested=rig.outfitStack;return render(0);
    }
    const active=outfitActivation(rig);
    drawing=mount({...model,rig});
    requested=rig.outfitStack;worn=next;
    for(const id of inertia.bones.keys())if(!active.constraints.has(id))inertia.bones.delete(id);
    for(const id of inertia.pendulums.keys())if(!active.pendulums.has(id))inertia.pendulums.delete(id);
    return render(0);
  }
  function dispose(){
    if(disposed)return;
    disposed=true;wrapper?.remove();stage?.replaceChildren();drawing=report=recording=null;
    messages.length=0;queue.reset();inputs.reset();driveInputs?.reset();inertia.bones.clear();inertia.pendulums.clear();
  }
  try{drawing=mount(model);render(0);}catch(e){dispose();throw e;}
  const control=(fn,paired)=>(...args)=>{alive();fn(...args);paired?.(...args);flush();};
  return {update,seek,setLoop,wear,dispose,get elapsed(){return elapsed;},get time(){return time;},
    get loop(){return clock.animation.loop;},get svg(){return drawing?.svg;},
    resetPhysics(){alive();return render(0,true,0);},
    warmupPendulums(seconds=2){
      alive();
      if(!Number.isFinite(seconds)||seconds<0||seconds>30)throw Error('摆链预热需要 0 到 30 秒');
      return render(0,false,seconds);
    },
    observe(){alive();return structuredClone(report);},
    // An already sampled editor pose should not advance the performance clock or fire events.
    previewPose(values,{time,live,sequenceTime,clipPreview}={}){
      alive();
      if(time!=null&&(!Number.isFinite(time)||time<0||time>model.animation.duration))throw Error('预览时间超出主轴');
      if(recording)throw Error('请先结束实时录制再试摆');
      const pose={...model.pose,...checkedPose(model.rig,values)};
      report=drawing.draw(pose,{time,animation:time!=null,live,sequenceTime,clipPreview});
      return report;
    },
    previewWear(ids=requested){alive();return outfitPreview(model.rig,ids);},
    play:control(queue.play),queue:control(queue.queue),clear:control(queue.clear),setMix:control(queue.setMix),
    input:control(inputs.input,driveInputs?.input),release:control(inputs.release,driveInputs?.release),
    get recordedFrames(){return recording?.length??0;},
    record(enabled,options){
      alive();
      const next=enabled?motionRecorder(model.rig.parameters,options):null;
      const frames=recording?.finish(elapsed,report);
      recording=next;return frames;
    },
    ...attachmentQueries(()=>{alive();return {svg:drawing.svg,screen:drawing.screen,attachments:report.modeling.attachments};})};
}
