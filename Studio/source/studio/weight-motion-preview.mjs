import {documentSession} from './model.mjs';
import {brushEdits} from './weight-stroke.mjs';
import {motionLimit,compareStroke,blendStroke} from './weight-motion-limit.mjs';
import {timeSliceMs,yieldToEditor,motionTimes,meshSamples,materialPoints} from './mesh-motion-samples.mjs';

const verificationPasses=5,margin=.995;

function* measure(base,trial,selected,{sample,times,view},focus){
  const start=sample(base,selected,true),end=sample(trial,selected,true);
  const report={...motionLimit(),samples:0,edgeOn:0};
  for(const time of times()){
    const a=start(time),b=end(time);
    for(const [i,{skin,state}] of a.entries()){
      const from=materialPoints(state),to=materialPoints(b[i].state);
      if(!from&&!to){report.edgeOn++;continue;}
      if(!from||!to)throw Error('本笔改变了网格侧向投影，需手工检查 '+skin.id);
      const previous=report.worst;
      compareStroke(report,skin,from,to,time);
      if(view&&(focus?time===focus.time&&skin.id===focus.id:report.worst!==previous)){
        report.view={triangles:skin.mesh.triangles,from:structuredClone(from),to:structuredClone(to)};
      }
    }
    report.meshes=a.length;report.samples++;
    yield time;
  }
  if(!Number.isFinite(report.minimum))throw Error('试刷网格始终侧对镜头，无法检查面积');
  return report;
}

// Both the editor and the CLI replay every candidate. Only the editor needs
// to yield to pointer events and retain the worst frame's vertex buffers.
export function* strokeTrials(model,cmd,ids,options){
  const base={...model,history:{cursor:0,entries:[]}},session=documentSession(base);
  const full=brushEdits(base,cmd,ids,options.targets),original=new Map(base.rig.skins.map(s=>[s.id,s]));
  const selected=new Set(full.commands.map(c=>c.value.id));
  const sample=(command,focus)=>measure(base,session.preview(command).model,selected,options,focus);
  const raw=yield* sample(full);
  if(raw.share===1)return {full,raw,share:1,verified:raw,recommended:full};
  let share=raw.share*margin;
  for(let i=0;i<verificationPasses&&share>1e-6;i++){
    const commands=full.commands.map(({value})=>({op:'skin.set',value:blendStroke(original.get(value.id),value,share)}));
    const recommended={...full,commands};
    const verified=yield* sample(recommended,raw.worst);
    if(verified.share===1)return {full,raw,share,verified,recommended};
    // Releasing an interpolated subdivision or changing a coupled seam can
    // make the edit nonlinear. Only return a candidate that was played back.
    share*=Math.min(.8,verified.share*margin);
  }
  return {full,raw,share:0};
}

export async function previewStroke(model,cmd,ids,fps,check,progress){
  const trials=strokeTrials(model,cmd,ids,{
    sample:meshSamples,times:()=>motionTimes(model.animation,fps),view:true
  });
  await yieldToEditor();check();
  let tick=performance.now();
  for(let step=trials.next();;step=trials.next()){
    if(step.done)return step.value;
    if(performance.now()-tick<timeSliceMs)continue;
    progress(step.value,model.animation.duration);
    await yieldToEditor();check();tick=performance.now();
  }
}
