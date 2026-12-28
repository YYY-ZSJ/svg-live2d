import {actorModel} from './scene-model.mjs';
import {samplePoses} from './ai-pick.mjs';

// Keep every candidate and the geometric order. A transparent control, a
// foreground costume and an actor during a dissolve may all cover one point.
export function scenePickHits(film,result){
  const groups=new Map();
  const samples=result.samples.map(s=>({...s,candidates:s.candidates.map(c=>({...c}))}));
  for(const sample of samples)for(const candidate of sample.candidates){
    const actor=film.shots[candidate.shot].actors[candidate.actor];
    const key=candidate.shot+'/'+candidate.actor;
    let group=groups.get(key);
    if(!group){
      const model=actorModel(film,actor);
      group={model,request:{at:candidate.time,points:[]},targets:[]};
      groups.set(key,group);
    }
    group.request.points.push(candidate.point);
    group.targets.push(candidate);
  }
  const jobs=[...groups.values()];
  const frames=samplePoses(jobs);
  for(const [i,job] of jobs.entries()){
    const frame=frames[i];
    if(frame?.at!==job.request.at||frame.samples.length!==job.targets.length)
      throw Error('分场命中帧与演员时钟或点数不符');
    for(const [j,target] of job.targets.entries()){
      const {point,stage,...hit}=frame.samples[j];
      target.revision=job.model.revision??0;
      target.hit=Object.fromEntries(Object.entries(hit).filter(([,value])=>value!=null));
    }
  }
  return {...result,samples,hit:true};
}
