import {applyModelEffect} from './motion-channel-mix.mjs';
import {sampleTrack} from './value-curve.mjs';

function unchanged(keys,source,rule){
  if(!source||keys?.length!==source.length||rule.mode!=='override')return false;
  if(rule.fadeIn!=null||rule.fadeOut!=null)return false;
  return keys.every(([t,v,curve],i)=>{
    const [time,value,ease]=source[i];
    return t===time&&v===value*rule.gain+rule.origin&&JSON.stringify(curve)===JSON.stringify(ease);
  });
}

// Compare in native coordinates. Converting back through a nonzero origin
// before comparing can make two untouched tracks look different.
export function independentEffects({mix,tracks},force){
  const groups=new Set(force?Object.keys(mix?.effects??{}):[]);
  function check(rule,keys){
    const id=rule.fromEffect;
    if(id&&!unchanged(keys,mix.effects?.[id],rule))groups.add(id);
  }
  for(const [name,rule] of Object.entries(mix?.channels??{})){
    check(rule,tracks[name]);
    if(rule.partner)check(rule.partner,rule.partner.keys);
  }
  return groups;
}

// If a segment is held, its value on the open interval may differ from one
// endpoint. Keep the before/after values separate from the value at the key.
function sided(keys){
  const before=new Map(),after=new Map();
  for(let i=1;i<keys.length;i++){
    const [start,a,curve]=keys[i-1],[end,b]=keys[i];
    if(curve==='step')before.set(end,a);
    if(curve==='inverseStep')after.set(start,b);
  }
  return (t,side)=>(side<0?before:side>0?after:null)?.get(t)??sampleTrack(keys,t);
}

const probes=[.125,.25,.5,.75,.875];
const fitDepth=20;
// Fit a polynomial cubic with linear time. This exactly represents the
// product of two linear tracks. Independently timed handles may need splits.
function fit(a,b,at,tolerance){
  const span=b-a;
  const values=probes.map(at);
  if(values.every((v,i)=>Math.abs(v-a-span*probes[i])<=tolerance))return 'linear';
  if(Math.abs(span)<tolerance)return;
  const s=(27*at(1/3)-8*a-b)/6,t=(27*at(2/3)-a-8*b)/6;
  const u=(2*s-t)/3,v=(2*t-s)/3;
  for(const [i,x] of probes.entries()){
    const y=1-x,estimate=a*y*y*y+3*u*x*y*y+3*v*x*x*y+b*x*x*x;
    if(Math.abs(estimate-values[i])>tolerance)return;
  }
  return [1/3,(u-a)/span,2/3,(v-a)/span];
}

export function composeEffect(keys,rule,effect,amount,parameter,losses){
  const value=sided(keys),group=sided(amount),{min,max}=parameter;
  const tolerance=Math.max(Number.EPSILON,(max-min)*1e-6),times=[...new Set([...keys,...amount].map(k=>k[0]))].sort((a,b)=>a-b);
  let clipped=false,limited=false;
  function sample(t,side=0){
    const v=applyModelEffect(rule,value(t,side),effect,group(t,side));
    const result=Math.max(min,Math.min(max,v));
    if(Math.abs(v-result)>tolerance)clipped=true;
    return result;
  }
  const out=[[times[0],sample(times[0])]];
  function append(time,v,ease){
    out.at(-1).push(ease);out.push([time,v]);
  }
  function interval(end,depth=0){
    const [start,a]=out.at(-1),b=sample(end);
    const curve=fit(a,b,u=>sample(start+u*(end-start)),tolerance);
    if(curve){append(end,b,curve);return;}
    const mid=(start+end)/2;
    if(depth===fitDepth||mid===start||mid===end){limited=true;append(end,b,'linear');return;}
    interval(mid,depth+1);interval(end,depth+1);
  }
  for(let i=1;i<times.length;i++){
    const a=times[i-1],b=times[i],left=sample(a,1),right=sample(b,-1);
    const atStart=out.at(-1)[1],atEnd=sample(b);
    if(left===right&&(left!==atStart||right!==atEnd)&&probes.every(u=>sample(a+u*(b-a))===left)){
      if(left!==atStart&&right!==atEnd)append((a+b)/2,left,'inverseStep');
      append(b,atEnd,right!==atEnd?'step':'inverseStep');continue;
    }
    // Leave enough separation to survive a float32 animation clock.
    const pad=Math.min((b-a)/4,Math.max(1,b)*2**-22);
    if(left!==atStart)append(a+pad,sample(a+pad),'inverseStep');
    if(right!==atEnd){
      interval(b-pad);
      append(b,atEnd,'step');
    }else interval(b);
  }
  if(clipped)losses.push(rule.id+' 叠加结果越出参数范围，独立曲线已限幅，淡变期间可能不同');
  if(limited)losses.push(rule.id+' 局部曲线达到细分精度上限，已线性近似');
  return out;
}
