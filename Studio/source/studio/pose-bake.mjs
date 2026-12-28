import {reduceFrames} from './key-reduction.mjs';
import {unit} from './geometry.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {boneWorld,inheritedAxes,relativeBone} from './skeleton-transform.mjs';
import {localValues,localPose,sampleFinal,validateFinal} from './final-pose.mjs';

export function boneDeviation(m,desired,length){
  const dx=m[4]-desired[4],dy=m[5]-desired[5];
  return Math.max(Math.hypot(dx,dy),Math.hypot(dx+length*(m[0]-desired[0]),dy+length*(m[1]-desired[1])),
    Math.hypot(dx+length*(m[2]-desired[2]),dy+length*(m[3]-desired[3])));
}

function articulated(model,frames,ids){
  const {ordered,byId,signs}=restBoneFrames(model.rig.bones??[]);
  for(const id of ids)if(!byId.has(id))throw Error('未找到录制骨 '+id);
  const selected=ordered.filter(b=>ids.includes(b.id));
  const keys=new Map();
  for(const b of selected)keys.set(b.id,frames.map(f=>{
    const m=f.bones?.[b.id];
    if(!m)throw Error('录制帧缺少骨矩阵 '+b.id);
    validateFinal(m,'world',frames[0].bones[b.id],b);
    return [f.time-frames[0].time,m,f.hold??'linear'];
  }));
  return {ordered,selected,keys,signs};
}

function parentOf(frame,b){
  if(!b.parent)return unit;
  const m=frame.bones[b.parent];
  if(!m)throw Error('烘焙局部姿态需要父骨 '+b.parent+' 的世界矩阵');
  return m;
}

// A live bone matters here only when it lies between two recorded bones.
// Keep their common ancestors above the selection in the original world frame.
function localChain({ordered,selected,keys}){
  if(selected.length<2||ordered.length===selected.length)return selected;
  const driven=new Set(keys.keys()),needed=new Set(keys.keys());
  for(const b of ordered)if(driven.has(b.parent))driven.add(b.id);
  for(let i=ordered.length-1;i>=0;i--){
    const {id,parent}=ordered[i];
    if(needed.has(id)&&driven.has(parent))needed.add(parent);
  }
  return ordered.filter(b=>needed.has(b.id));
}

function localTracks(data,frames,tolerance,sampleLocal=sampleFinal){
  const {keys,signs}=data;
  const rows=localChain(data).map(b=>{
    const track=keys.get(b.id),sign=signs.get(b.parent)??1;
    const values=frames.map((f,i)=>{
      const m=f.bones[b.id];
      if(!m)throw Object.assign(Error('局部烘焙在 '+f.time+' 秒缺少中间骨 '+b.id+' 的世界矩阵'),{frameIndex:i});
      const p=relativeBone(b,b.parent,parentOf(f,b),m,signs.get(b.id),sign);
      return track?[track[i][0],localValues(p),track[i][2]]:p;
    });
    return {b,sign,values,write:!!track};
  });
  // Evaluate the entire selected chain before deciding to drop a sample.
  // Independent local error bounds would add up over the length of the chain.
  function error(i,j,k){
    const world=new Map();let worst=0;
    for(const {b,sign,values,write} of rows){
      const p=write?localPose(sampleLocal([values[i],values[j]],'local',values[k][0])):values[k];
      const parent=world.get(b.parent)??parentOf(frames[k],b);
      const m=boneWorld(parent,inheritedAxes(parent,b.inherit,sign),p,b);
      world.set(b.id,m);
      worst=Math.max(worst,boneDeviation(m,frames[k].bones[b.id],b.length));
    }
    return worst;
  }
  const keep=reduceFrames(frames.map((_,i)=>i),tolerance,error,frames);
  return rows.filter(r=>r.write).map(r=>keep.map(i=>r.values[i]));
}

export function boneTracks(model,frames,bones,space,tolerance,sampleLocal){
  if(!bones.length)return [];
  if(!['world','local'].includes(space))throw Error('烘焙空间应为 world 或 local');
  const data=articulated(model,frames,bones),{selected,keys}=data;
  const rows=space==='local'?localTracks(data,frames,tolerance,sampleLocal):selected.map(b=>{
    const list=keys.get(b.id);
    const error=(i,j,k)=>boneDeviation(sampleFinal([list[i],list[j]],space,list[k][0]),list[k][1],b.length);
    return reduceFrames(list,tolerance,error,frames);
  });
  return selected.map(({id},i)=>({kind:'final',id:'final-'+id,target:id,channel:space,keys:rows[i]}));
}
