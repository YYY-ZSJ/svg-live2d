import {boundaries,crossing} from './bake-grid.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {neighbor64,shiftedClock} from './interop-asset-spine-clock.mjs';
import {bakeIssue} from './interop-asset-bake-plan.mjs';

export const maxTintFrames=65534;
const jumpEpsilon=1e-7;
export const tintIssue=(id,message,hint='请错开色键或拆分动作，bake.slots 也可只选其他槽位')=>
  bakeIssue('slots','槽位「'+id+'」'+message,hint);

function largest(a,b){
  let peak=0,channel;
  for(const key of Object.keys(a)){
    const d=Math.abs(a[key]-b[key]);
    if(d>peak){peak=d;channel=key;}
  }
  return {channel,peak};
}

// A reversed layer can retain the value at the key for several adjacent
// doubles. Locate the actual step, ignoring smooth changes across the pad.
function jumps(source,id,read){
  const end=source.animation.duration,times=new Set([0,end]),cuts=new Set(),steps=new Set();
  function add(t,cut){
    if(t<0||t>end)return;
    times.add(t);
    if(cut)cuts.add(t);
    if(times.size>maxTintFrames)throw tintIssue(id,'的色键边界超过 '+maxTintFrames+' 个');
  }
  boundaries(source,0,end,add,{tints:new Set([id])});
  let scale=Math.max(1,end);
  for(const l of source.animation.layers){
    scale=Math.max(scale,Math.abs(l.offset/l.rate));
    add(l.start+l.fadeIn);add(l.end-l.fadeOut);
  }
  const anchors=[...times].sort((a,b)=>a-b),pad=32*Number.EPSILON*scale;
  function inspect(lo,hi){
    if(!(lo<hi))return;
    const a=read(lo),b=read(hi),{channel,peak}=largest(a,b);
    if(peak<=jumpEpsilon)return;
    const at=crossing(lo,hi,t=>Math.abs(read(t)[channel]-a[channel])<peak/2);
    if(largest(read(neighbor64(at,-1)),read(at)).peak>jumpEpsilon)steps.add(at);
  }
  for(const [i,t] of anchors.entries())if(cuts.has(t)){
    if(i)inspect(Math.max(anchors[i-1],t-pad),t);
    if(t<end)inspect(t,Math.min(anchors[i+1],t+pad));
  }
  return {anchors,steps:[...steps].sort((a,b)=>a-b)};
}

export function tintKnots(source,id,read,clock,snapSteps,report){
  const {anchors,steps}=jumps(source,id,read);
  const duration=source.animation.duration,end=Math.fround(duration);
  if(!Number.isFinite(end)||end<=0)throw tintIssue(id,'的主轴时长无法用单精度表示');
  const points=new Map(),shifted=shiftedClock();
  for(const at of anchors){
    const time=Math.fround(at);
    points.set(time,{time,value:read(time)});
  }
  let previous=0;
  for(const at of steps){
    const base=Math.fround(at),tick=base>=at||clock.shared(at,base)?base:neighbor32(at,1);
    if(!(tick>previous&&tick<=end))throw tintIssue(id,'在 '+at+' 秒的色键切换无法分离或超过片尾');
    if(tick!==at){
      if(!snapSteps)throw bakeIssue('snapSteps','槽位「'+id+'」色键 '+at+' 秒需对齐至 '+tick,
        '请显式设 bake.snapSteps:true 核对色键与事件、附件的先后');
      report.tintSnapped++;
      const delta=Math.abs(tick-at);
      if(delta>report.tintMaxShift)Object.assign(report,{tintMaxShift:delta,tintSourceTime:at,tintSnappedTime:tick,tintWorst:id});
      if(!shifted.add(at,tick))throw tintIssue(id,'在 '+at+' 秒附近有两个色键共用同一单精度间隔');
    }
    clock.checkSwitch(at,tick,{field:'slots',label:'槽位「'+id+'」色键'});
    const before=neighbor32(tick,-1);
    points.set(before,{time:before,value:read(neighbor64(at,-1)),hold:'step'});
    points.set(tick,{time:tick,value:read(at)});
    previous=tick;
  }
  return {anchors,outputTime:shifted.outputTime,points:[...points.values()].sort((a,b)=>a.time-b.time)};
}
