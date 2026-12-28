import {crossing} from './bake-grid.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {neighbor64} from './interop-asset-spine-clock.mjs';
import {boneIssue} from './interop-asset-spine-bone-plan.mjs';

// Partial path rotation can cross the ±180° shortest-angle branch without
// an authored key. A rapid movement alone does not justify a hold.
const maxProbes=4096;

function* candidates(frames,bones,tolerance){
  for(let i=0;i<frames.length-1;i++){
    const a=frames[i],b=frames[i+1],dt=b.time-a.time;
    if(a.hold)continue;
    for(const {id,length} of bones){
      const gap=(p,q)=>boneDeviation(p.bones[id],q.bones[id],length);
      const size=gap(a,b);
      if(size<=2*tolerance)continue;
      const trend=(p,q)=>p&&q?gap(p,q)*dt/(q.time-p.time):0;
      if(size>2*Math.max(trend(frames[i-1],a),trend(b,frames[i+2])))yield {a,b,id,length,size};
    }
  }
}

function locate({a,b,id,length,size},sample,tolerance){
  const read=time=>sample(time).world.get(id);
  const earlier=t=>boneDeviation(read(t),a.bones[id],length)<size/2;
  const at=crossing(a.time,b.time,earlier);
  if(boneDeviation(read(neighbor64(at,-1)),read(at),length)<=tolerance)return;
  const near=Math.fround(at),tick=near>=at?near:neighbor32(at,1),prev=neighbor32(tick,-1);
  if(!(prev>a.time&&tick<b.time&&earlier(prev)&&!earlier(tick)))
    throw boneIssue(id+' 在 '+at+' 秒的路径急转无法独立表示','请把相邻骨键与急转错开，或拆分这段路径');
  return {at,prev,tick,id};
}

export function pathCuts(model,plan,frames,merged,report){
  const ids=new Set();
  for(const c of model.rig.constraints??[])if(c.type==='path'&&plan.rules.has(c.id))
    for(const id of c.bones)ids.add(id);
  if(!ids.size)return [];
  const bones=model.rig.bones.filter(b=>ids.has(b.id)),jumps=new Map();
  let probes=0;
  function sample(time){
    if(++probes>maxProbes)throw boneIssue('路径急转定位超过 '+maxProbes+' 次探测','请拆分动作或减少同时合入的导向骨');
    return evaluateFrames(model,[{time}],{bones}).next().value.skeleton;
  }
  for(const pair of candidates(frames,bones,report.boneTolerance)){
    const cut=locate(pair,sample,report.boneTolerance);
    if(!cut)continue;
    const {at,prev,tick,id}=cut;
    if(jumps.has(tick)&&jumps.get(tick).at!==at||merged.some(t=>t>prev&&t<tick))
      throw boneIssue(id+' 在 '+at+' 秒的路径跳变与其他取样过近','请将相邻切换或骨键分开后再交接');
    jumps.set(tick,cut);
  }
  if(jumps.size)Object.assign(report,{bonePathCuts:jumps.size,bonePathProbes:probes});
  const ordered=[...jumps.values()].sort((a,b)=>a.at-b.at);
  for(let i=1;i<ordered.length;i++)if(ordered[i-1].tick>=ordered[i].prev)
    throw boneIssue('相邻路径跳变共用单精度间隔 '+ordered[i].at,'请分开两次跳转后再交接');
  return ordered;
}
