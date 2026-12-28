import {crossing,neighbor64} from './bake-grid.mjs';
import {parameterTrack} from './parameter-cycle.mjs';
import {clipPhase} from './motion-layers.mjs';
import {clockTime,reverseCurve,slowestCurveTime} from './value-curve.mjs';

export function directPlayback(layer,clip,reverse=false){
  const clock=reverse?layer.offset===clip.duration&&layer.rate===-1:layer.offset===0&&layer.rate===1;
  return clock&&!clip.mix&&layer.end-layer.start===clip.duration&&!layer.loop&&
    layer.mode==='override'&&layer.weight===1&&!layer.fadeIn&&!layer.fadeOut;
}

const linear=keys=>keys?.length&&keys.every((key,i)=>i===keys.length-1||key[2]==='linear');

// A layer ends on the left of an internal cut. Check the nearest representable
// time on each side, even if another authored key is less than a microsecond away.
export function neighbor(t,other){
  return other>t?crossing(t,other,x=>x<=t):-crossing(-t,-other,x=>x<=-t);
}

// An affine clip clock can map several adjacent document times to exactly
// the same local key. Keep the entire plateau on its authored side of a step.
function plateauEdges(animation,a,b){
  const step=a.hold==='step',cut=step?b.time:a.time,other=step?a.time:b.time;
  const near=neighbor(cut,other),points=new Set();
  for(const layer of animation.layers){
    if(cut<=layer.start||cut>=layer.end)continue;
    const clip=animation.clips.find(c=>c.id===layer.clip);
    const local=t=>clipPhase(layer,clip,t),value=local(cut);
    if(local(near)!==value||local(other)===value)continue;
    const t=step?crossing(a.time,b.time,x=>local(x)!==value):
      neighbor(crossing(a.time,b.time,x=>local(x)===value),a.time);
    points.add(t);
  }
  return [...points].sort((x,y)=>x-y);
}

export function* withPlateaus(animation,grid,precision,maxSamples){
  const clock=t=>clockTime(t,precision);
  let previous,count=0;
  for(const frame of grid){
    if(previous?.hold){
      let last=clock(previous.time);
      for(const time of plateauEdges(animation,previous,frame)){
        if(clock(time)<=last||clock(time)>=clock(frame.time))continue;
        if(++count>maxSamples)throw Error('阶跃平台超过采样预算');
        yield {time,hold:previous.hold};
        last=clock(time);
      }
    }
    if(++count>maxSamples)throw Error('烘焙超过采样预算');
    yield frame;previous=frame;
  }
}

function edge(times,t,duration){
  if(t>0)times.add(neighbor(t,0));
  times.add(t);
  if(t<duration)times.add(neighbor(t,duration));
}

// D - t can stay on one local time over many document ticks, or skip it.
// Probe both edges even on continuous curves. A step into an inverse step
// must retain both edges as keys or the middle value can disappear.
function reverseSpan(duration,local,times,enters=false,leaves=false){
  const t=duration-local;
  const first=enters||t>0&&duration-neighbor64(t,-1)===local?
    crossing(0,duration,x=>duration-x>local):t;
  const last=leaves||t<duration&&duration-neighbor64(t,1)===local?
    neighbor64(crossing(0,duration,x=>duration-x>=local),-1):t;
  times.add(t);times.add(first);times.add(last);
  const start=enters?first:leaves?last:t;
  return [start,leaves?last:start];
}

function reverseKeys(keys,duration,times,maxSamples){
  if(keys.length>maxSamples)return;
  const out=[];
  for(let i=keys.length-1;i>=0;i--){
    const [local,v,curve]=keys[i];
    const enters=i+1<keys.length&&curve==='inverseStep',leaves=i>0&&keys[i-1][2]==='step';
    const [start,last]=reverseSpan(duration,local,times,enters,leaves);
    if(start>last||out.length&&start<=out.at(-1)[0])return;
    if(i+1<keys.length&&Array.isArray(curve)){
      const u=slowestCurveTime(curve);
      if(u!==undefined)reverseSpan(duration,local+(keys[i+1][0]-local)*u,times);
    }
    if(start<last)out.push([start,v,'step']);
    const ease=i?reverseCurve(keys[i-1][2]):keys.at(-1)[2];
    out.push(ease===undefined?[last,v]:[last,v,ease]);
    if(times.size>maxSamples)return;
  }
  return out;
}

// Stream additional checks instead of retaining a second copy of a long take.
export function* reverseProbes(frames){
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1].time,b=frames[i].time;
    const left=neighbor64(a,1),right=neighbor64(b,-1);
    if(left<b)yield left;
    if(right>left)yield right;
  }
}

// Retain the base values at interior joins. Only allow rounding noise from
// evaluating a full override, never turn a deliberate jump into a ramp.
function aligned(parameter,base,t,value,reference){
  const authored=parameterTrack(parameter,base,t);
  const expected=reference?reference(t):authored;
  const scale=Math.max(1,Math.abs(expected),Math.abs(value));
  return Math.abs(expected-value)<=Number.EPSILON*scale*4?authored:undefined;
}

function patchKeys(parameter,base,{layer,clip,keys},duration,reference){
  if(!clip.baked||!directPlayback(layer,clip)||!linear(keys)||
      keys[0][0]!==0||keys.at(-1)[0]!==clip.duration)return;
  const {start,end}=layer;
  const patch=[];
  for(const [t,value] of keys){
    const time=t===clip.duration?end:start+t;
    if(patch.length&&time<=patch.at(-1)[0])return;
    const join=time===start&&start>0||time===end&&end<duration;
    const v=join?aligned(parameter,base,time,value,reference):value;
    if(v===undefined)return;
    patch.push([time,v,'linear']);
  }
  return patch;
}

// A cut on a key keeps the neighboring curve intact. Between keys, only a
// straight line can be split without changing the easing on the retained side.
function safeCut(keys,next,time){
  return !next||next===keys.length||keys[next-1][0]===time||keys[next][0]===time||keys[next-1][2]==='linear';
}

export function spliceRecording(parameter,{keys:source,parts,reverse},duration,maxSamples){
  if(parameter.repeat||parameter.timePrecision)return;
  const times=new Set([0,duration]),result=[];
  const keys=reverse?reverseKeys(source,duration,times,maxSamples):source;
  if(!keys)return;
  const reference=reverse?t=>parameterTrack(parameter,source,duration-t):undefined;
  let next=0,lastEnd=0;
  for(const part of [...parts].sort((a,b)=>a.layer.start-b.layer.start)){
    const {start,end}=part.layer;
    if(start<lastEnd||part.keys.length>maxSamples)return;
    const patch=patchKeys(parameter,keys,part,duration,reference);
    if(!patch)return;
    while(next<keys.length&&keys[next][0]<start)result.push(keys[next++]);
    if(!safeCut(keys,next,start))return;
    if(result.at(-1)?.[0]===start)result.pop();
    if(result.length)times.add(result.at(-1)[0]);
    while(next<keys.length&&keys[next][0]<=end)next++;
    if(!safeCut(keys,next,end))return;
    if(end<duration&&keys[next-1]?.[0]===end)patch[patch.length-1]=keys[next-1];
    if(next<keys.length)times.add(keys[next][0]);
    edge(times,start,duration);edge(times,end,duration);
    for(const key of patch){result.push(key);times.add(key[0]);}
    if(times.size>maxSamples)return;
    lastEnd=end;
  }
  while(next<keys.length)result.push(keys[next++]);
  return {keys:result,frames:[...times].sort((a,b)=>a-b).map(time=>({time}))};
}
