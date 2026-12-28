import {defaultStepRate} from './bone-physics-step.mjs';
import {physicsHz} from './dynamics-solver.mjs';
import {heldConstraint} from './animated-constraints.mjs';
import {clipPhase,layerPlacement} from './motion-layers.mjs';
import {discreteActive} from './property-sampler.mjs';
import {clipHits} from './motion-events.mjs';
import {clockTime} from './value-curve.mjs';

// Check quarter ticks as well as output frames. Keep a quarter of the error
// budget for interpolation between those probes.
export const checkHz=physicsHz*4;
export const reductionShare=.75;

function heldRow(row,{slots,orders}){
  return row?.kind==='constraint'&&heldConstraint(row.channel)||
    row?.kind==='slot'&&slots?.has(row.target)||row?.kind==='order'&&orders?.has(row.target);
}

function visitKeys(model,owner,visit,options){
  function track(keys,precision,row) {
    const held=heldRow(row,options);
    for(let i=0;i<keys.length;i++){
      const [time,,curve]=keys[i],previous=keys[i-1]?.[2];
      // Property tracks first take effect at their first key, even a single reset.
      const enters=!!row&&i===0&&time>0;
      const cut=enters||i>0&&(previous==='step'||held&&previous===undefined)||i<keys.length-1&&curve==='inverseStep';
      visit(clockTime(time,precision),cut,curve==='inverseStep');
    }
  }
  for(const [id,keys] of Object.entries(owner.tracks))track(keys,model.rig.parameters[id].timePrecision);
  // A one-frame wink can live entirely on the Model effect or the other eye.
  for(const keys of Object.values(owner.mix?.effects??{}))track(keys);
  for(const rule of Object.values(owner.mix?.channels??{}))if(rule.partner)track(rule.partner.keys);
  for(const row of owner.propertyTracks??[]){
    if(['bone','constraint','final','projection','path','spring'].includes(row.kind)||
      options.includeDeform&&row.kind==='deform'||row.kind==='tint'&&options.tints?.has(row.target)||heldRow(row,options))
      track(row.keys,row.timePrecision,row);
  }
}

// Inverting the affine clip clock can put an edge one representable time
// late. Locate the transition on the same clock used for actual playback.
function layerCut(layer,clip,key,time,inverse){
  if(time<=layer.start||time>=layer.end)return time;
  // A step followed by an inverse step can have a third value only at the key.
  if(clipPhase(layer,clip,time)===key)return time;
  const forward=layer.rate>0;
  function before(t){
    const local=clipPhase(layer,clip,t);
    if(layer.loop&&(key===0||key===clip.duration))return forward===(local>clip.duration/2);
    return forward===(inverse?local<=key:local<key);
  }
  const pad=Number.EPSILON*16*Math.max(1,time,Math.abs(layer.offset/layer.rate));
  const a=Math.max(layer.start,time-pad),b=Math.min(layer.end,time+pad);
  return before(a)&&!before(b)?crossing(a,b,before):time;
}

// Adjacent representable master tick, on the nonnegative timeline.
export function neighbor64(t,direction){
  const value=new Float64Array([t===0?0:t]);
  new BigUint64Array(value.buffer)[0]+=BigInt(direction);
  return value[0];
}

export function crossing(a,b,before){
  for(;;){
    const mid=a+(b-a)/2;
    if(mid===a||mid===b)return b;
    if(before(mid))a=mid;else b=mid;
  }
}

// Held constraints, slots and draw orders switch at the effective layer weight, even if
// neither the clip nor the master has a key at that instant.
function fadeCuts(layer,clip,add,options){
  if(!clip.propertyTracks?.some(r=>heldRow(r,options)))return;
  const {start,end,fadeIn,fadeOut}=layer;
  const weight=t=>layerPlacement(layer,clip,t,end).weight;
  let a=Math.max(start,end-fadeOut),b=Math.min(end,start+fadeIn);
  // Mixed clips can overlap the two fades. Their product has one maximum.
  while(a<b){
    const u=a+(b-a)/3,v=b-(b-a)/3;
    if(u===a||v===b||u>=v)break;
    if(weight(u)<weight(v))a=u;else b=v;
  }
  const peak=a+(b-a)/2,active=t=>discreteActive(weight(t));
  if(!active(peak))return;
  if(!active(start))add(crossing(start,peak,t=>!active(t)),true);
  if(!active(end))add(crossing(peak,end,active),true);
}

export function boundaries(model,from,to,add,options={}){
  const a=model.animation;
  visitKeys(model,a,add,options);
  for(const layer of a.layers??[]){
    if(!layer.enabled||!layer.weight||layer.end<from||layer.start>to)continue;
    const clip=a.clips.find(c=>c.id===layer.clip);
    // Event thresholds do not suppress a layer's poses.
    const source={...layer,eventMinWeight:0};
    const place=(time,cut,inverse)=>clipHits(source,{time},clip,from,to,t=>{
      add(cut?layerCut(layer,clip,time,t,inverse):t,cut);
    });
    add(layer.start,true);add(layer.end,true);fadeCuts(layer,clip,add,options);
    if(layer.loop)place(0,true);
    visitKeys(model,clip,place,options);
  }
}

function* spaced(from,to,fps){
  const n=Math.ceil((to-from)*fps-1e-9);
  if(n<1)throw Error('烘焙范围太短');
  for(let i=0;i<=n;i++)yield i===n?to:from+i/fps;
}

export function* bakeProbes(frames){
  for(let i=0;i<frames.length;i++){
    const t=frames[i].time;
    if(i){
      const a=frames[i-1].time;
      // The midpoint of an S curve can fall exactly on the straight segment.
      for(const fraction of [.25,.5,.75]){
        const time=a+fraction*(t-a);
        if(a<time&&time<t)yield {time,left:i-1};
      }
    }
    yield {time:t};
  }
}

export function* bakeGrid(model,{from,to,fps,protectChanges,channels=[],bones=[],includeDeform=false,singleTime=false,onCut,onMerged,extraBoundaries,maxSamples=Infinity}){
  let count=0;
  function check(n){
    if(n>maxSamples)throw Error('烘焙超过 '+maxSamples+' 个采样点，请缩短 from、to 区间或减少通道');
  }
  function sample(time,hold){
    check(++count);
    return hold?{time,hold}:{time};
  }
  if(!protectChanges){
    for(const time of spaced(from,to,fps))yield sample(time);
    return;
  }
  const marks=new Map();
  function add(time,cut=false){
    if(time<from||time>to)return;
    if(cut&&!marks.get(time))onCut?.(time);
    if(cut||!marks.has(time))marks.set(time,cut);
    check(marks.size);
  }
  for(const rate of [fps,checkHz])for(const t of spaced(from,to,rate))add(t);
  boundaries(model,from,to,add,{includeDeform});
  if(bones.length){
    const rules=(model.rig.constraints??[]).filter(c=>c.type==='physics'&&c.solver==='steps');
    for(const rate of new Set(rules.map(c=>c.rate??defaultStepRate))){
      for(let i=Math.ceil(from*rate);i<=Math.floor(to*rate);i++)add(i/rate,true);
    }
  }
  // A mapped clip can return exact master ticks that must stay distinct.
  const exact=extraBoundaries?.(marks,add);
  const single=singleTime||channels.some(id=>model.rig.parameters[id]?.timePrecision==='float32');
  const unit=single?2**-23:Number.EPSILON;
  const spacing=t=>Math.max(1,t-from)*unit*4;
  // Coincident regular, solver and clip keys may differ by a few ULPs.
  const times=[];
  for(const t of [...marks.keys()].sort((a,b)=>a-b)){
    const last=times.at(-1);
    // An authored accent may occupy just one double between local keys.
    const separate=!single&&(exact?.has(last)||exact?.has(t));
    if(last!==undefined&&t-last<spacing(t)&&!(last===from&&t===to)&&!separate){
      if(singleTime&&marks.get(last)&&marks.get(t))throw Error('单精度时钟无法分离两个切换时刻 '+last+'、'+t);
      const replace=last!==from&&(marks.get(t)||t===to);
      onMerged?.(replace?last:t);
      if(replace)times[times.length-1]=t;
      if(marks.get(last)||marks.get(t))marks.set(times.at(-1),true);
    }else times.push(t);
  }
  // A value at the exact boundary can differ from both one-sided limits.
  // Hold each side over at most a microsecond for double-precision tracks.
  for(let i=0;i<times.length;i++){
    const t=times[i];
    if(!marks.get(t)){yield sample(t);continue;}
    const delta=Math.max(1e-6,spacing(t));
    const left=Math.min(delta,(t-times[i-1])/3),right=Math.min(delta,(times[i+1]-t)/3);
    if(left>=spacing(t)/2)yield sample(t-left,'step');
    if(right>=spacing(t)/2){
      yield sample(t,'inverseStep');
      yield sample(t+right);
    }else yield sample(t);
  }
}
