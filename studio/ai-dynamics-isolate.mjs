import {neighbor64 as neighbor} from './bake-grid.mjs';
import {documentSession} from './model.mjs';
import {windowOf,otherWriter,temporaryId} from './ai-dynamics-refresh.mjs';

export function freshTake(source,spec,bones,name){
  const {from:start=0,to:end=source.animation.duration}=spec;
  const layer={op:'motion-layer',id:name,clip:spec.id,start,end};
  otherWriter(source,layer,new Set(bones),start,end<source.animation.duration?neighbor(end,-1):end);
  return {source,from:start,to:end,space:spec.space??'world',layer:name,report:{range:[start,end]},edits:take=>[take,layer]};
}

function outside([start,end],duration,open,fps){
  const times=new Set();
  if(start>0){
    times.add(0);times.add(Math.max(0,start-1/fps));times.add(neighbor(start,-1));
  }
  if(end<duration){
    if(open)times.add(end);
    times.add(neighbor(end,1));times.add(Math.min(duration,end+1/fps));
  }
  return [...times].sort((a,b)=>a-b);
}

// A straight join between endpoints erases a fast action inside the fade.
// Only the sampling copy owns this temporary track. The final keys use
// normal, editable full-weight poses and can be refreshed again.
function blend(take,original,record,span,{id:target,fps=30,tolerance=.1,marks}){
  const {animation:a}=original;
  let id=target+'.isolate';
  while(a.clips?.some(c=>c.id===id)||take.source.animation.clips?.some(c=>c.id===id)||
    a.layers?.some(l=>l.id==='take-'+id))id+='-';
  const [from,to]=span.range,commands=[];
  const proof=record(take.source,{id,space:take.space,from,to,fps,tolerance:tolerance/2,layer:true,marks},c=>commands.push(c));
  const [,layer]=commands;
  layer.fadeIn=span.from-from;layer.fadeOut=to-span.to;
  take.source=documentSession({...original}).preview({op:'batch',commands}).model;
  take.report.trial={error:proof.maxError,worst:proof.worst,checks:proof.checks};
  take.tolerance=tolerance/2;
}

// Replacing a take must not fade over its own old fades. A partial
// replacement within a longer take still needs its current boundary poses.
function underlay(original,take,spec,layer){
  if(!spec.refresh)return original;
  const {animation}=original;
  if(spec.instance)return {...original,animation:{...animation,layers:animation.layers.filter(l=>l!==layer)}};
  if(layer.start===take.from&&layer.end===take.to)return {...original,animation:take.source.animation};
  return original;
}

export function isolateTake(take,original,spec,record,followers){
  if(spec.layer===false)throw Object.assign(Error('临时试力需要把结果挂回主轴'),{at:'dynamics.bake.isolate',hint:'省略 layer 或填 true'});
  const {fps=30,bridgeFrames=1}=spec;
  const {range}=take.report,[from,to]=range,duration=original.animation.duration;
  const span=windowOf(original,{from,to,fps,bridgeFrames},{start:0,end:duration});
  const layer=spec.refresh&&original.animation.layers.find(l=>l.id===take.layer);
  const fades=from!==span.from||to!==span.to;
  // For a hard cut with live descendants the trial's force must act only
  // on the recorded bones. Replay that take over the original child springs.
  if(fades||followers){
    const base=underlay(original,take,spec,layer);
    if(layer&&base===original)take.report.bridgeBase='current';
    blend(take,base,record,span,spec);
    if(spec.instance&&spec.refresh)take.temporary=temporaryId(take.source,spec.id);
  }
  const edge=layer&&!spec.instance?layer.end:to;
  const open=to<duration&&to===edge;
  take.excludeEnd=open;
  take.outside=outside(range,duration,open,fps);
  Object.assign(take.report,{isolated:true,bridgeFrames:fades?bridgeFrames:0});
}
