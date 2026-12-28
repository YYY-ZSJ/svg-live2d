import {fields} from './ai-cues.mjs';
import {documentSession} from './model.mjs';
import {checkHz,neighbor64 as neighbor} from './bake-grid.mjs';
import {boneTiming} from './bake-bone-scope.mjs';
import {sliderClock} from './bake-slider-clock.mjs';
import {captureTimeline,evaluateFrames} from './capture-timeline.mjs';
import {recordedClip} from './motion-bake.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {observedBones,fitReplay} from './ai-dynamics-refine.mjs';
import {checkClipClock,previousPoseTimes,refreshSource} from './ai-dynamics-refresh.mjs';
import {freshTake,isolateTake} from './ai-dynamics-isolate.mjs';
import {instanceSource} from './ai-dynamics-instance.mjs';
import {prepareMarks,markClock,markedFrames,observeMarks} from './ai-dynamics-marks.mjs';

const minPrecision=1e-7;
function* probes(frames,excludeEnd,exactCuts){
  for(let i=0;i<frames.length;i++){
    const time=frames[i].time;
    if(i){
      const {time:previous,hold}=frames[i-1],mid=(time+previous)/2;
      // A retimed cut can be correct a microsecond away but switch one
      // representable timestamp early or late on the new layer.
      const cut=exactCuts&&hold?(hold==='step'?neighbor(time,-1):neighbor(previous,1)):undefined;
      if(cut>previous&&cut<mid)yield {time:cut,boundary:true};
      if(previous<mid&&mid<time)yield {time:mid,between:true,left:i-1};
      if(cut>mid&&cut<time)yield {time:cut,boundary:true};
    }
    if(!excludeEnd||i<frames.length-1)yield {time};
  }
}

function* replayTimes(frames,{excludeEnd,exactCuts,previousTimes}){
  let i=0;
  for(const sample of probes(frames,excludeEnd,exactCuts)){
    while(previousTimes[i]<sample.time)yield {time:previousTimes[i++]};
    if(previousTimes[i]===sample.time)i++;
    yield sample;
  }
  while(i<previousTimes.length)yield {time:previousTimes[i++]};
}

function observe(report,frame,target,{id,length}){
  const a=frame.skeleton,b=target;
  const diff=boneDeviation(a.solvedWorld.get(id),b.solvedWorld.get(id),length);
  const error=a.projected||b.projected?Math.max(diff,boneDeviation(a.world.get(id),b.world.get(id),length)):diff;
  if(!Number.isFinite(error))throw Error(id+' 的末端或骨轴偏差无效');
  if(error>report.maxError){
    report.maxError=error;report.worst={bone:id,time:frame.time,between:!!frame.between};
    if(frame.boundary)report.worst.boundary=true;
  }
  return error;
}

// A zero-weight fade can put a nominal layer cut on a continuous pose.
// Keep real jumps, including a simultaneous step on any parent or projection.
function joinEdges(model,options,frames){
  const first=frames[0],last=frames.at(-1),prior=frames.at(-2),pairs=[];
  if(first.time>0&&first.hold==='inverseStep')pairs.push([first,first.time,neighbor(first.time,1)]);
  if(last.time<model.animation.duration&&prior.hold==='step')pairs.push([prior,neighbor(last.time,-1),last.time]);
  if(!pairs.length)return;
  const run=evaluateFrames(model,pairs.flatMap(([,a,b])=>[{time:a},{time:b}]),options);
  for(const [hold] of pairs){
    const a=run.next().value,b=run.next().value;
    const check={maxError:0};
    if(model.rig.bones.every(bone=>observe(check,a,b.skeleton,bone)<=minPrecision))delete hold.hold;
  }
}

// Replay both takes against the same source evaluation, including any
// unbaked ancestors. Test the origin and both axes even for a stationary tip.
function compare(source,target,{bones,watch,tolerance,marks},frames,check){
  const {prior,edgesOnly}=check;
  const selected=new Set(bones),ids=new Set(watch),rows=source.rig.bones.filter(b=>ids.has(b.id));
  const followerCount=watch.length-bones.length;
  const run=m=>{
    const times=edgesOnly?frames:replayTimes(frames,check);
    return marks===undefined?evaluateFrames(m,times,{bones}):markedFrames(m,times,marks);
  };
  const original=run(source),replay=run(target),previous=prior&&run(prior);
  const before={maxError:0};
  const rejected=new Set();
  let budget,followerError=0;
  const report={samples:frames.length,holds:frames.filter(f=>f.hold).length,checks:0,maxError:0};
  for(const frame of original){
    const current=replay.next().value,old=previous?.next().value;
    report.checks++;
    let driven=0,follow=0;
    for(const bone of rows){
      if(old)observe(before,frame,old.skeleton,bone);
      const error=observe(report,frame,current.skeleton,bone);
      if(selected.has(bone.id))driven=Math.max(driven,error);else follow=Math.max(follow,error);
    }
    if(old&&frame.marks)observeMarks(before,frame,old);
    const downstream=frame.marks?Math.max(follow,observeMarks(report,frame,current)):follow;
    if(Math.max(driven,downstream)>tolerance+minPrecision&&frame.between&&!frames[frame.left].hold)
      rejected.add(frame.left);
    // Estimate the observed amplification at this pose, not the ratio
    // of two unrelated peaks taken at different times.
    followerError=Math.max(followerError,follow);
    if(downstream>tolerance+minPrecision)budget=Math.min(budget??tolerance,tolerance*(driven/downstream));
  }
  if(followerCount)report.followers={count:followerCount,maxError:+followerError.toPrecision(7)};
  if(report.marks)report.marks.maxError=+report.marks.maxError.toPrecision(7);
  if(report.maxError<minPrecision)delete report.worst;
  if(before.maxError<minPrecision)delete before.worst;
  return {proof:report,before,budget,indices:[...rejected]};
}

function optionsFor(model,spec,bones){
  fields(spec,['id','space','from','to','fps','tolerance','layer','refresh','bridgeFrames','instance','isolate','marks'],'dynamics.bake');
  const {id,space='world',from=0,to=model.animation.duration,fps=30,tolerance=.1,layer=false,refresh=false}=spec;
  if(typeof id!=='string'||!id.trim()||typeof layer!=='boolean'||typeof refresh!=='boolean')
    throw Error('dynamics.bake 需要片段 id，layer 和 refresh 为布尔值');
  if(spec.instance!==undefined&&(typeof spec.instance!=='string'||!spec.instance.trim()))
    throw Error('dynamics.bake.instance 需要原图层 ID');
  if(spec.isolate!==undefined&&typeof spec.isolate!=='boolean')throw Error('dynamics.bake.isolate 需要布尔值');
  if(!refresh&&!spec.instance&&!spec.isolate&&spec.bridgeFrames!==undefined)throw Error('bridgeFrames 需要 refresh:true、instance 或 isolate:true');
  if(!['world','local'].includes(space)||!Number.isFinite(tolerance)||tolerance<0)
    throw Error('烘焙需要 world 或 local 空间，以及非负 tolerance');
  if(!refresh&&!spec.instance&&model.animation.clips?.some(c=>c.id===id))throw Error('片段已存在 '+id+'，重烘原片段请用 refresh:true');
  const marks=spec.marks===undefined?undefined:prepareMarks(model,spec.marks);
  return {id,space,from,to,fps,bones,watch:observedBones(model.rig,bones),tolerance,protectChanges:true,
    marks,includeDeform:!!marks};
}

function checkWindow(old,target,options,refresh,before){
  const edges=refresh.outside.map(time=>({time}));
  const all=old.rig.bones.map(b=>b.id);
  const scope=refresh.report.isolated?{...options,bones:all,watch:all}:options;
  const check=compare(old,target,scope,edges,{edgesOnly:true}).proof;
  if(check.maxError>minPrecision){
    const error=Error('重烘会改变选区外 '+(check.worst.bone??check.worst.target)+' 在 '+check.worst.time+' 秒的姿态');
    error.at='dynamics.bake.refresh';
    error.hint='相邻主轴时刻可能落在同一片段时刻。可用 bridgeFrames:1 留出衔接，或调整 from、to';
    throw error;
  }
  return {...refresh.report,beforeError:+before.maxError.toPrecision(7),beforeWorst:before.worst,
    outsideChecks:check.checks,outsideError:+check.maxError.toPrecision(7)};
}

function layerName(model,id){
  let name='take-'+id;
  while(model.animation.layers?.some(l=>l.id===name))name+='-';
  return name;
}

export function bakeBones(model,spec,bones,emit,original=model){
  const options=optionsFor(model,spec,bones);
  const request=spec.isolate?{...spec,bridgeFrames:0}:spec;
  let refresh;
  if(request.instance)refresh=instanceSource(model,request,bones);
  else if(request.refresh)refresh=refreshSource(model,request,bones);
  if(spec.isolate){
    refresh??=freshTake(model,spec,bones,layerName(model,spec.id));
    const record=(source,trial,add)=>bake(source,trial,optionsFor(source,trial,bones),add);
    isolateTake(refresh,original,spec,record,options.watch.length>bones.length);
  }
  return bake(original,spec,options,emit,refresh);
}

function bake(original,spec,options,emit,refresh){
  const source=refresh?.source??original,bones=options.bones;
  if(refresh)Object.assign(options,{space:refresh.space,from:refresh.from,to:refresh.to});
  const requested=options.tolerance;
  if(refresh?.tolerance!==undefined)options.tolerance=refresh.tolerance;
  const {id,from,to,space,fps,tolerance}=options;
  const clock={};
  if(source.rig.sliders?.length){
    const issue=(message,hint)=>Object.assign(Error(message),{at:'dynamics.bake',hint});
    const scope=boneTiming(source,options.watch,issue,options.marks&&markClock(options.marks));
    options.extraBoundaries=sliderClock(source,scope,clock,issue);
  }
  const frames=captureTimeline(source,options);
  if(refresh?.report.trial)joinEdges(source,options,frames);
  const name=layerName(original,id),layer={op:'motion-layer',id:name,clip:id,start:from,end:to};
  const previousTimes=spec.refresh||spec.instance?previousPoseTimes(original,spec.refresh?refresh.layer:spec.instance,options):[];
  const check={prior:refresh&&original,excludeEnd:refresh?.excludeEnd,previousTimes,
    exactCuts:!!spec.instance||!!clock.boneSliders||options.includeDeform};
  function trial(boneTolerance){
    if(clock.boneSliders||spec.isolate)checkClipClock(frames,from);
    const clip=recordedClip(source,{...options,boneTolerance,id:refresh?.temporary??id,frames});
    const commands=refresh?refresh.edits(clip,frames):[clip,layer];
    const target=documentSession({...original}).preview({op:'batch',commands}).model;
    return {commands,target,...compare(source,target,options,frames,check)};
  }
  const {commands,target,proof,before,refinement}=fitReplay(source,options,frames,trial,minPrecision);
  if(proof.maxError>tolerance+minPrecision){
    const {bone,time,target,point,vertex}=proof.worst;
    const subject=bone??target+(point?' 材料点 ['+point+']':' 顶点 '+vertex);
    const error=Error(subject+' 在 '+time+' 秒的'+(bone?'骨轴':'画布')+'偏差 '+proof.maxError.toPrecision(6)+' 超过 '+tolerance);
    error.at=bone?'dynamics.bake':'dynamics.bake.marks';
    error.hint=proof.worst.boundary?'切换两侧的主轴时刻在片段里无法正确分开。请调整 from 或在切换处分段':
      '检查阶跃、局部父级与范围，必要时缩短截取区间或换空间新建片段';
    throw error;
  }
  const window=refresh&&checkWindow(original,target,options,refresh,before);
  const tracks=commands[0].propertyTracks??commands.map(c=>c.value);
  if(window)window.tracks=tracks.length;
  for(const cmd of commands)if(cmd!==layer||spec.layer)emit(cmd,cmd.op==='motion-layer'?'dynamics.bake.layer':'dynamics.bake');
  const keys=tracks.reduce((sum,row)=>sum+row.keys.length,0);
  return {id,space,from,to,fps,checkHz,tolerance:requested,layer:refresh?.layer??(spec.layer?name:null),
    keys,...proof,...clock,...window&&{refresh:window},refinement,maxError:+proof.maxError.toPrecision(7)};
}
