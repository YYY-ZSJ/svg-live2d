import {sequenceChoice} from './modeling-outfits.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';

// Keep the switch visible at its exact frame boundary, even if the closest
// Spine float32 clock would otherwise round it to just after that frame.
export function frameTime(time){
  return Math.fround(time)>time?neighbor32(time,-1):Math.fround(time);
}

// Bound allocation for untrusted delay/fps values before expanding time into keys.
const maxExpandedKeys=1_000_000;
export function* sequenceTimes(slot,duration,stop=Infinity){
  const {fps,mode,frames,index=0}=slot.sequence;
  const end=Math.min(duration,stop);
  const count=mode==='once'?frames.length-1-index:frames.length===1?0:Math.floor(end*fps);
  if(count>maxExpandedKeys)throw Error(slot.id+' 序列的换帧次数过多，请分段导出');
  for(let i=0;i<=count;i++){
    const t=i/fps;
    if(t>duration||t>=stop)break;
    yield t;
  }
}

export function sequenceKeys(slot,duration,stop){
  const keys=[];
  for(const t of sequenceTimes(slot,duration,stop)){
    const time=frameTime(t);
    if(time>=Math.fround(stop))break;
    const name=sequenceChoice(slot.sequence,t);
    if(keys.at(-1)?.name===name)continue;
    if(time<=keys.at(-1)?.time)throw Error(slot.id+' 的换帧间隔小于 Spine 时钟精度');
    keys.push({time,name});
  }
  return keys;
}

// Both local 4.2 readers switch this fraction of a frame before the nominal
// boundary. Use the same tolerance before quantizing the generated key time.
const switchLead=1e-5;
function importedKeys(keys,frames,duration){
  if(!Array.isArray(keys)||!keys.length)throw Error('序列关键帧为空');
  let delay=0;
  const out=[];
  for(const [i,key] of keys.entries()){
    const {mode='hold',index=0}=key,t=Math.fround(key.time??0);
    const stop=i+1<keys.length?Math.fround(keys[i+1].time):Infinity;
    if(!Number.isFinite(t)||t<0||!(t<stop)||!Number.isInteger(index)||index<0||index>=frames.length)
      throw Error('序列帧编号或时间无效');
    delay=Math.fround(key.delay??delay);
    if(typeof mode!=='string')throw Error('序列播放模式无效');
    const reverse=mode.endsWith('Reverse'),play=reverse?mode.slice(0,-7):mode;
    if(!['hold','loop','once','pingpong'].includes(play)||play!=='hold'&&!(delay>0&&Number.isFinite(delay)))
      throw Error('序列播放模式或换帧间隔无效');
    const end=Math.min(duration,stop);
    let count=play==='hold'||frames.length===1?0:Math.floor((end-t)/delay+switchLead);
    if(play==='once')count=Math.min(count,frames.length-index-1);
    if(out.length+count>maxExpandedKeys)throw Error('换帧次数过多，请分段导入');
    const sequence={frames,fps:1,mode:play,reverse,index};
    for(let j=0;j<=count;j++){
      const time=j===0?t:Math.fround(t+(j-switchLead)*delay);
      if(time>=stop)break;
      const name=sequenceChoice(sequence,j);
      if(out.at(-1)?.name===name)continue;
      if(time<=out.at(-1)?.time)throw Error('换帧间隔小于 Spine 时钟精度');
      out.push({time,name});
    }
  }
  return out;
}

export function expandSequenceTimelines(animation,slot,records,duration){
  const selection=animation.slots?.[slot.name]?.attachment??[];
  const updates=[],channels=[];
  for(const {skin,key,frames} of records){
    const track=animation.attachments?.[skin]?.[slot.name]?.[key];
    if(!track?.sequence)continue;
    const steps=importedKeys(track.sequence,frames,duration);
    if(steps.length+updates.length>maxExpandedKeys)throw Error('换帧次数过多，请分段导入');
    for(const step of steps)updates.push({...step,key});
    channels.push(track);
  }
  if(!channels.length)return 0;
  for(const [i,{time=0,name=null}] of selection.entries()){
    if(!Number.isFinite(time)||time<0||i&&Math.fround(time)<=Math.fround(selection[i-1].time??0))
      throw Error('原有附件换帧时间无效');
    updates.push({time:Math.fround(time),name});
  }
  updates.sort((a,b)=>a.time-b.time);
  const frames=new Map(),attachment=[];
  let visible=slot.attachment??null;
  for(const [i,{time,key,name}] of updates.entries()){
    if(key==null)visible=name;
    else frames.set(key,name);
    if(updates[i+1]?.time===time)continue;
    const current=frames.get(visible)??visible;
    if(!attachment.length||attachment.at(-1).name!==current)attachment.push({time,name:current});
  }
  if(attachment.at(-1).time<Math.fround(duration))attachment.push({time:duration,name:attachment.at(-1).name});
  for(const track of channels)delete track.sequence;
  animation.slots={...animation.slots,[slot.name]:{...animation.slots?.[slot.name],attachment}};
  return attachment.length;
}
