import {switchChannels,switchTracks} from './part-switch.mjs';
import {sampleTrack} from './value-curve.mjs';
import {partId} from './cubism-pose.mjs';

export function poseMap(rig){
  const map=Object.create(null);
  for(const group of rig.partSwitches??[]){
    for(const m of group.members)for(const name of switchChannels(m))map[partId(rig,group,name)]=name;
  }
  return map;
}

// Accept only exact one-hot switches. Keep edited or ambiguous opacity curves intact.
function expand(group,tracks,duration){
  const times=new Set([0]);
  for(const keys of Object.values(tracks)){
    for(const [i,[time,v,curve]] of keys.entries()){
      if(v!==0&&v!==1||i<keys.length-1&&curve!=='step')throw Error('部件曲线含连续值或非阶跃插值');
      times.add(time);
    }
  }
  const events=[];
  for(const time of [...times].sort((a,b)=>a-b)){
    const shown=name=>Object.hasOwn(tracks,name)?sampleTrack(tracks[name],time):0;
    const active=group.members.filter(m=>shown(m.parameter));
    if(active.length!==1)throw Error(time+' 秒时不是唯一主件可见');
    for(const m of group.members)for(const link of m.links??[])
      if(Object.hasOwn(tracks,link)&&shown(link)!==shown(m.parameter))throw Error('跟随部件有独立的切换时刻 '+link);
    events.push([time,active[0].parameter]);
  }
  return switchTracks(group,events,duration);
}

export function applyPoseTracks(rig,{mix,tracks,duration},losses){
  const applied=[];
  for(const group of rig.partSwitches??[]){
    const names=group.members.flatMap(switchChannels),original=Object.create(null);
    if(!names.some(n=>mix.channels[n]?.target==='PartOpacity'))continue;
    try{
      for(const n of names){
        if(!tracks[n])continue;
        const r=mix.channels[n];
        if(r?.target!=='PartOpacity'||r.gain!==1||r.origin!==0||r.mode!=='override')
          throw Error('组内已有其他映射或参数曲线 '+n);
        original[n]=tracks[n];
      }
      const expanded=expand(group,original,duration);
      for(const n of names){
        const r=mix.channels[n]??={id:partId(rig,group,n),target:'PartOpacity',mode:'override',gain:1,origin:0};
        // A null source marks a generated linked or inactive channel. Keep the original
        // steps only for optional lossless export after checking the entire group.
        r.sourceSteps=original[n]??null;
        tracks[n]=expanded[n];
      }
      applied.push(group.id);
    }catch(e){losses.push(group.id+' 保留原部件曲线 · '+e.message);}
  }
  return applied;
}

export function poseExport(rig,clip,losses){
  const ids=new Map(),steps=new Map(),rules=clip.mix?.channels??{};
  for(const group of rig.partSwitches??[]){
    const names=group.members.flatMap(switchChannels);
    for(const n of names)ids.set(n,partId(rig,group,n));
    if(!names.some(n=>rules[n]&&Object.hasOwn(rules[n],'sourceSteps')))continue;
    try{
      const entries=names.filter(n=>rules[n]?.sourceSteps).map(n=>[n,rules[n].sourceSteps]);
      const proposal=expand(group,Object.fromEntries(entries),clip.duration);
      if(names.some(n=>!rules[n]||JSON.stringify(clip.tracks[n])!==JSON.stringify(proposal[n])))
        throw Error('生成后的键、组或淡变时长被修改');
      for(const n of names)steps.set(n,rules[n].sourceSteps);
    }catch(e){losses.push(group.id+' 按当前透明度曲线导出，请复核目标端的淡变 · '+e.message);}
  }
  return {ids,steps};
}
