import {fields} from './ai-cues.mjs';
import {defaultRoute,faceMapping} from './face-response.mjs';
import {recordedTargets} from './motion-bake.mjs';
import {faceChannels,trimFrames} from './performance-take.mjs';
import {trackingStates} from './take-tracking.mjs';
import {parameterTrack,parameterDelta} from './parameter-cycle.mjs';

export const takeHelp={
  usage:'ai 角色.svgrig.json take 录制.json [筛查.json|-]',
  duration:'从零回编时，timeline.duration 原样取 duration，裁切后优先取 clipDuration。check 只核对录制片段，主轴末帧另用 sample 或 expect。',
  units:'相对录制首帧的秒数。from、to 限制范围，channels 默认匹配头像，all 查全部已知参数。peaks 是离中立最远的 [时间,值]，times 最多 12 个，返回最近实测帧。brief:true 可单取 times 的列和行、check 或 spikes。',
  marks:'gaps 是相邻采样间隔超过 gap 的位置。closed 是单眼或双眼闭合 ≥80% 的连续采样。tracking 为 null 表示未记录，missing 为曾收到信号后中断，anchors 给邻近有效采样或 null。ranges 保留最长 limit 段的首末观测时间。',
  spikes:'spikes:0.5 筛单帧峰谷，与前后两帧各差至少一半量程，按较小一侧的幅度保留前 limit 条。values 为前、中、后实测值。候选可能是刻意节拍，请复核后再决定是否修补。',
  examples:[{from:3,to:5,channels:['yaw','blink'],times:[3.2,4.1]},{gap:.15,limit:3}],
  check:'check:{clip:"take",tolerance:0.012} 逐样本核对录制片段，默认检查片段所有参数轨。裁切片段需给同一 from、to。',
  repair:'用 ai do 的 performance.repair 修主轴。整段从零原速正放可直接取两侧有效锚点，裁切、移位、变速或反放请先用 sample 核对换算后的主轴秒数。'
};

const round=n=>Number(n.toFixed(9));
const maxSamples=12;
const closedThreshold=.8;

// A layer includes its final sample only when its end equals the timeline end.
function stamp(source,frame){
  const seconds=frame.time-source[0].time;
  return frame===source.at(-1)?seconds:round(seconds);
}

function initialGap(frames){
  const dt=new Float64Array(frames.length-1);
  for(let i=0;i<dt.length;i++)dt[i]=frames[i+1].time-frames[i].time;
  dt.sort();
  const middle=Math.floor(dt.length/2);
  const median=dt.length%2?dt[middle]:(dt[middle-1]+dt[middle])/2;
  return Math.max(.12,3*median);
}

function longest(ranges,limit,span=([a,b])=>b-a){
  ranges.sort((a,b)=>span(b)-span(a));
  return {count:ranges.length,ranges:ranges.slice(0,limit)};
}

function samplingGaps(frames,gap,from,to,limit){
  const ranges=[],origin=frames[0].time;
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1].time-origin,b=frames[i].time-origin;
    if(a<to-1e-9&&b>from+1e-9&&b-a>gap+1e-9)ranges.push([stamp(frames,frames[i-1]),stamp(frames,frames[i])]);
  }
  return {above:round(gap),...longest(ranges,limit)};
}

function intervals(frames,time,gap,match,limit,anchors){
  const ranges=[];
  let run=false;
  for(const [i,f] of frames.entries()){
    if(!match(f,i)){run=false;continue;}
    if(!run||f.time-frames[i-1].time>gap+1e-9)ranges.push([i,i]);
    else ranges.at(-1)[1]=i;
    run=true;
  }
  const top=longest(ranges,limit,([a,b])=>frames[b].time-frames[a].time);
  const result={count:top.count,ranges:top.ranges.map(([a,b])=>[time(frames[a]),time(frames[b])])};
  if(anchors&&top.count)result.anchors=top.ranges.map(([a,b])=>anchors(a-1,b+1));
  return result;
}

function signalSamples(source,frames,offset){
  const states=[];
  let current='unknown';
  for(let i=0;i<offset+frames.length;i++){
    const state=source[i].tracking;
    if(state!==undefined){
      if(!trackingStates.includes(state))throw Object.assign(Error('未知跟踪状态'),{at:'take.frames['+i+'].tracking'});
      current=state;
    }
    if(i>=offset)states.push(current);
  }
  return current==='unknown'?null:states;
}

function signalStatus(frames,states,time,gap,limit){
  if(!states)return null;
  function anchors(left,right){
    if(states[left]!=='tracked'||states[right]!=='tracked'||frames[left+1].time-frames[left].time>gap+1e-9||
       frames[right].time-frames[right-1].time>gap+1e-9)return null;
    return [time(frames[left]),time(frames[right])];
  }
  const result={states:[...new Set(states)]};
  for(const state of new Set(['missing',...result.states])){
    if(state==='tracked')continue;
    result[state]=intervals(frames,time,gap,(_,i)=>states[i]===state,limit,state==='missing'?anchors:null);
  }
  return result;
}

function spikeCandidates(model,frames,channels,states,{origin,gap,threshold,limit}){
  // A decimal step such as 0.7 - 0.2 can fall just below its threshold.
  const cutoff=threshold*(1-Number.EPSILON),top=[];
  let count=0;
  for(let i=1;i+1<frames.length;i++){
    const a=frames[i-1],b=frames[i],c=frames[i+1];
    if(b.time-a.time>gap+1e-9||c.time-b.time>gap+1e-9)continue;
    if(states&&(states[i-1]!=='tracked'||states[i]!=='tracked'||states[i+1]!=='tracked'))continue;
    for(const id of channels){
      const p=model.rig.parameters[id],v=b.pose[id];
      const left=parameterDelta(p,v,a.pose[id]),right=parameterDelta(p,v,c.pose[id]);
      if(Math.sign(left)!==Math.sign(right))continue;
      const strength=Math.min(Math.abs(left),Math.abs(right))/(p.max-p.min);
      if(!Number.isFinite(strength)||strength<cutoff)continue;
      count++;
      if(top.length===limit&&strength<=top.at(-1).strength)continue;
      top.push({id,i,strength});
      top.sort((a,b)=>b.strength-a.strength);
      if(top.length>limit)top.pop();
    }
  }
  // Full precision keeps repair joins exactly on the recording's original keys.
  const sec=i=>frames[i].time-origin;
  const items=top.map(({id,i})=>({id,at:sec(i),anchors:[sec(i-1),sec(i+1)],
    values:[frames[i-1].pose[id],frames[i].pose[id],frames[i+1].pose[id]]}));
  const hint='仅供复核，可能是刻意动作。锚点按录制首帧计秒。'+(states?'':'本段未记录跟踪状态。');
  return {count,items,hint};
}

function channelPeaks(model,frames,channels,time,offset){
  const peaks={};
  for(const name of channels){
    const {min,max,default:rest=Math.min(max,Math.max(min,0))}=model.rig.parameters[name];
    let distance=0;
    for(const [i,f] of frames.entries()){
      const v=f.pose?.[name];
      if(!Number.isFinite(v)||v<min||v>max)
        throw Object.assign(Error('录制帧缺失或越界 '+name),{at:'take.frames['+(offset+i)+'].pose.'+name});
      if(Math.abs(v-rest)>distance){
        distance=Math.abs(v-rest);
        peaks[name]=[time(f),round(v)];
      }
    }
  }
  return peaks;
}

function eyeRanges(model,frames,channels,time,gap,limit){
  const params=model.rig.parameters,map=faceMapping(params);
  const eyes=['blink','blinkL','blinkR'].filter(k=>channels.includes(map[k])).map(k=>defaultRoute(params,k,map[k]));
  if(!eyes.length)return;
  const closed=f=>eyes.some(({target,output:[a,b]})=>(f.pose[target]-a)/(b-a)>=closedThreshold);
  return intervals(frames,time,gap,closed,limit);
}

function nearest(frames,channels,time,times,from,to){
  if(!Array.isArray(times)||!times.length||times.length>maxSamples||!frames.length)
    throw Error('times 需要在有采样的范围内指定 1 到 '+maxSamples+' 个时间点');
  return times.map((t,i)=>{
    if(!Number.isFinite(t)||t<from||t>to)
      throw Object.assign(Error('时间点超出筛查范围'),{at:'take.times['+i+']'});
    let lo=0,hi=frames.length-1;
    while(lo<hi){
      const i=Math.floor((lo+hi)/2);
      if(t>(time(frames[i])+time(frames[i+1]))/2+1e-9)lo=i+1;
      else hi=i;
    }
    const frame=frames[lo];
    return {at:time(frame),pose:Object.fromEntries(channels.map(id=>[id,round(frame.pose[id])]))};
  });
}

function referenceClip(model,check){
  const {clip='take',tolerance=0}=fields(check,['clip','tolerance'],'take.check');
  const take=model.animation?.clips?.find(c=>c.id===clip);
  if(!take?.baked||take.mix)throw Object.assign(Error('请指定一段已回编的录制片段'),{at:'take.check.clip'});
  if(!Number.isFinite(tolerance)||tolerance<0)throw Object.assign(Error('误差上限需要非负数'),{at:'take.check.tolerance'});
  return {take,tolerance};
}

function compareClip(model,source,frames,channels,{take,tolerance}){
  if(!frames.length||!channels.length||channels.some(id=>!Object.hasOwn(take.tracks,id)))
    throw Error('请选择录制片段中已有参数与采样');
  const matchesDuration=list=>Math.abs(list.at(-1).time-list[0].time-take.duration)<1e-9;
  let origin=source[0].time;
  if(!matchesDuration(source)){
    if(!matchesDuration(frames))throw Error('时长与录制片段不符，裁切片段请指定回编时的 from、to');
    origin=frames[0].time;
  }
  let failed=0,maxError=0,worst;
  for(const id of channels){
    const p=model.rig.parameters[id],keys=take.tracks[id];
    for(const f of frames){
      const value=parameterTrack(p,keys,f.time-origin,'smooth',p.timePrecision);
      const diff=Math.abs(parameterDelta(p,value,f.pose[id]));
      if(diff>tolerance+1e-9)failed++;
      if(diff>maxError){maxError=diff;worst={id,at:stamp(source,f)};}
    }
  }
  const check={clip:take.id,samples:frames.length*channels.length,tolerance,failed,maxError:round(maxError)};
  if(check.maxError>0)check.worst=worst;
  return check;
}

export function reviewTake(model,source,options={}){
  const {from=0,to=Infinity,limit=2,times,brief=false,spikes}=fields(options,
    ['from','to','channels','times','gap','limit','check','brief','spikes'],'take');
  if(typeof brief!=='boolean')throw Error('brief 需要布尔值');
  if(spikes!==undefined&&(!Number.isFinite(spikes)||spikes<=0||spikes>1))
    throw Object.assign(Error('spikes 需要大于 0 且不超过 1 的量程比例'),{at:'take.spikes'});
  const frames=trimFrames(source,from,to,'take');
  const duration=source.at(-1).time-source[0].time;
  if(from>duration||to!==Infinity&&to>duration+1e-9)throw Error('筛查范围超出录制时长 '+duration);
  const {channels:available}=recordedTargets(model,source);
  const reference=options.check===undefined?null:referenceClip(model,options.check);
  const {channels:chosen,gap=initialGap(source)}=options;
  const defaults=reference?Object.keys(reference.take.tracks):faceChannels(model,available);
  const channels=chosen==='all'?available:chosen===undefined?defaults:chosen;
  if(!Array.isArray(channels)||channels.some(id=>!available.includes(id))||new Set(channels).size!==channels.length)
    throw Error('请选择不重复的录制参数，可用 '+available.slice(0,16).join(' '));
  if(spikes!==undefined&&!channels.length)
    throw Object.assign(Error('筛查单帧峰谷需要选定录制参数，可用 channels:"all"'),{at:'take.channels'});
  if(!Number.isFinite(gap)||gap<=0||!Number.isInteger(limit)||limit<1||limit>8)
    throw Error('gap 需要正秒数，limit 需要 1 到 8 的整数');
  const time=f=>stamp(source,f);
  const offset=frames.length?source.indexOf(frames[0]):0;
  const states=signalSamples(source,frames,offset);
  const report={duration,frames:frames.length,channels,gaps:samplingGaps(source,gap,from,to,limit),
    tracking:signalStatus(frames,states,time,gap,limit),
    peaks:channelPeaks(model,frames,channels,time,offset),
    closed:eyeRanges(model,frames,channels,time,gap,limit)};
  if((from!==0||to!==Infinity)&&frames.length)report.span=[time(frames[0]),time(frames.at(-1))];
  if(frames.length>1&&frames.length<source.length)report.clipDuration=frames.at(-1).time-frames[0].time;
  if(reference)report.check=compareClip(model,source,frames,channels,reference);
  if(times!==undefined)report.samples=nearest(frames,channels,time,times,from,Math.min(to,duration));
  if(spikes!==undefined)report.spikes=spikeCandidates(model,frames,channels,states,{origin:source[0].time,gap,threshold:spikes,limit});
  if(brief){
    const {check,samples}=report;
    if(samples||check||report.spikes)return {
      ...(samples&&{columns:['seconds',...channels],rows:samples.map(s=>[s.at,...channels.map(id=>s.pose[id])])}),
      ...(check&&{check}),...(report.spikes&&{spikes:report.spikes})};
    delete report.peaks;delete report.channels;
  }
  return report;
}
