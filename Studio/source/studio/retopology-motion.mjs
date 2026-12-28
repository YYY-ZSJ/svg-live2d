import {at,invert} from './geometry.mjs';
import {triangleArea} from './keyforms.mjs';
import {foldAreaTolerance} from './skin-surface.mjs';
import {materialOverlap} from './material-overlap.mjs';
import {motionTimes,meshSamples,materialPoints,timeSliceMs,yieldToEditor} from './mesh-motion-samples.mjs';

function flipped(mesh,points){
  let count=0;
  for(const [a,b,c] of mesh.triangles)
    if(triangleArea(points[a],points[b],points[c])<=foldAreaTolerance)count++;
  return count;
}

function world(state){
  return state.points.map(p=>at(state.base,p));
}

function comparablePoints(state){
  // A view on an SVG ancestor can collapse the canvas even with no bone projection.
  try{if(!invert(state.base).every(Number.isFinite))return null;}
  catch{return null;}
  return materialPoints(state);
}

function pair(first,second,view){
  if(!second)throw Error('换网格后未找到关联绘片 '+first.skin.id);
  const before=first.skin.mesh,after=second.skin.mesh;
  const {compare,...coverage}=materialOverlap(before,after);
  const report={id:first.skin.id,...coverage,original:0,folded:0,edgeOn:0,hidden:0,nested:false};
  return {report,measure(time,frame){
    const a=first.state,b=second.state;
    const pending=frame?.meshes?.[second.skin.target??second.skin.id]?.guard?.unresolved;
    if(pending?.length)report.unresolved??={time,face:pending[0]};
    if(!a.alpha||!b.alpha)report.hidden++;
    const parent=first.warpedParent??second.warpedParent;
    if(parent!==undefined){
      report.nested=true;
      report.incomplete??={time,parent};
    }
    const old=comparablePoints(a),current=comparablePoints(b);
    if(!old||!current){report.edgeOn++;report.incomplete??={time,edgeOn:true};return;}
    report.original+=flipped(before,old);
    const folds=flipped(after,current);
    report.folded+=folds;
    if(folds&&report.firstFold===undefined)report.firstFold=time;
    const from=world(a),to=world(b),peak=compare(from,to);
    if(!peak||report.peak&&report.peak.distance>=peak.distance)return;
    report.peak={...peak,time};
    if(!view)return;
    const inverted=after.triangles.filter(([i,j,k])=>triangleArea(current[i],current[j],current[k])<=foldAreaTolerance);
    report.view={from,to,oldTriangles:before.triangles,triangles:after.triangles,folds:inverted};
  }};
}

// The actual playback output includes fold protection. Unlike a weight trial,
// two topologies must be compared at matching material positions.
export function retopologySamples(start,end,{view=false}={}){
  let pairs;
  return time=>{
    let frame;
    const before=start(time),after=end(time,value=>{frame=value;});
    pairs??=before.map(a=>pair(a,after.find(b=>b.skin.id===a.skin.id),view));
    for(const p of pairs)p.measure(time,frame);
    return pairs.map(p=>p.report);
  };
}

export async function reviewRetopology(base,draft,ids,fps,check,progress){
  const selected=new Set(ids);
  const start=meshSamples(base,selected),end=meshSamples(draft,selected);
  const sample=retopologySamples(start,end,{view:true});
  let surfaces,frames=0,tick=performance.now();
  for(const time of motionTimes(base.animation,fps)){
    surfaces=sample(time);
    frames++;
    if(performance.now()-tick<timeSliceMs)continue;
    progress(time,base.animation.duration);
    await yieldToEditor();check();tick=performance.now();
  }
  check();
  return {frames,fps,surfaces};
}
