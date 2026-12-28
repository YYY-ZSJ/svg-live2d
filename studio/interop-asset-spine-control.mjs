import {neighbor64} from './interop-asset-spine-clock.mjs';
import {crossing} from './bake-grid.mjs';
import {clipPhase,layerPlacement} from './motion-layers.mjs';
import {trackSegment} from './value-curve.mjs';
import {pendulumOutputIds} from './pendulum-planar.mjs';
import {sequenceChoice} from './modeling-outfits.mjs';
import {sequenceTimes} from './interop-spine-sequence.mjs';
import {bakeIssue} from './interop-asset-bake-plan.mjs';

const issue=(slot,reason)=>bakeIssue('slots',slot.id+' 的附件参数 '+slot.parameter+' '+reason,
  '请错开连续淡变，或先将该槽位换装转为 slot 直接附件键');

// sequenceChoice applies a small frame tolerance. Locate its actual change
// once per frame instead of rounding every frame to the nominal fps clock.
export function sequenceCuts(slot,end,add,nominal){
  let previous=0,current=sequenceChoice(slot.sequence,0);
  function visit(t){
    const next=sequenceChoice(slot.sequence,t);
    if(next!==current){
      const actual=crossing(previous,t,u=>sequenceChoice(slot.sequence,u)===current);
      add(actual);nominal.set(actual,t);
    }
    previous=t;current=next;
  }
  for(const t of sequenceTimes(slot,end))visit(t);
  visit(end);
}

function changes(slot,owner,time,precision){
  const keys=owner.tracks[slot.parameter];
  if(!keys)return false;
  const [i,j]=trackSegment(keys,time,'smooth',precision),curve=keys[i][2];
  if(i===j||keys[i][1]===keys[j][1]||curve==='step'||curve==='inverseStep')return false;
  if(Array.isArray(curve)&&!(0<=curve[1]&&curve[1]<=curve[3]&&curve[3]<=1))
    throw issue(slot,'含可能折返的贝塞尔段，位置 '+time+' 秒');
  return true;
}

// A single varying scalar followed by constant mixes and clamps stays
// monotone. Two moving sources may cross a threshold twice between keys.
function movingTerms(slot,animation,layers,t,precision){
  let count=Number(changes(slot,animation,t,precision));
  for(const {layer,clip} of layers){
    const placed=layerPlacement(layer,clip,t,animation.duration);
    if(!placed?.weight)continue;
    if(placed.weight===1&&layer.mode==='override')count=0;
    if(changes(slot,clip,placed.local,precision))count++;
    if(t<layer.start+layer.fadeIn||t>layer.end-layer.fadeOut)count++;
  }
  return count;
}

// In reverse playback, several adjacent master times may round to the
// same local key. Isolate that plateau before testing a changing fade.
function segmentCuts(layers,p,precision,edges,add){
  for(const {layer,clip} of layers){
    const keys=clip.tracks[p];
    if(keys.length<2)continue;
    function segment(t){
      const [i,j,u]=trackSegment(keys,clipPhase(layer,clip,t),'smooth',precision);
      return keys[i][2]==='inverseStep'&&u===1?j:i;
    }
    for(let i=1;i<edges.length;i++){
      if(edges[i]<=layer.start||edges[i-1]>=layer.end)continue;
      const a=neighbor64(edges[i-1],1),b=neighbor64(edges[i],-1);
      if(a>=b)continue;
      const mid=a+(b-a)/2,key=segment(mid);
      if(segment(a)!==key)add(crossing(a,mid,t=>segment(t)!==key));
      if(segment(b)!==key)add(crossing(mid,b,t=>segment(t)===key));
    }
  }
}

export function parameterCuts(source,slot,times,add,value,overridden){
  const {rig,animation}=source,p=slot.parameter,parameter=rig.parameters[p];
  if(rig.parameterDrivers?.some(d=>d.target===p)||pendulumOutputIds(rig.pendulums).includes(p))
    throw issue(slot,'由参数映射或摆链控制');
  const clips=new Map(animation.clips.map(c=>[c.id,c])),layers=[];
  for(const layer of animation.layers){
    const clip=clips.get(layer.clip);
    if(!clip.tracks[p])continue;
    if(clip.mix)throw issue(slot,'含独立通道混合层 '+layer.id);
    layers.push({layer,clip});
    if(layer.fadeIn)add(layer.start+layer.fadeIn);
    if(layer.fadeOut)add(layer.end-layer.fadeOut);
  }
  const sorted=()=>[...times].sort((a,b)=>a-b);
  let edges=sorted();
  segmentCuts(layers,p,parameter.timePrecision,edges,add);
  if(times.size>edges.length)edges=sorted();
  for(let i=1;i<edges.length;i++){
    const a=neighbor64(edges[i-1],1),b=neighbor64(edges[i],-1),mid=a+(b-a)/2;
    if(a>=b||overridden(mid))continue;
    const moving=movingTerms(slot,animation,layers,mid,parameter.timePrecision);
    if(!moving)continue;
    if(parameter.repeat||moving>1)throw issue(slot,'在主轴 '+mid+' 秒附近循环取值或有多项同时连续变化');
    add(a);add(b);
    const v=value(a),w=value(b);
    if(v===w)continue;
    for(const {at} of slot.stops)if(at>Math.min(v,w)&&at<=Math.max(v,w))
      add(crossing(a,b,t=>v<w?value(t)<at:value(t)>=at));
  }
}
