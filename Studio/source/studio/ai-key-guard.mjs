import {inwardTime32} from './float32-time.mjs';
import {bezierParameter,clockTime,curveValid,handles,trackSegment} from './value-curve.mjs';

// Keep only the outside part of the original Bézier. The new segment between
// the two guard keys remains editable with ordinary Studio curve handles.
function splitAxis(a,b,u,at,left){
  if(at===(left?0:1))throw Error('切点与端点等值且中段有起伏，请改用已有键作为边界');
  const v=1-u;
  if(left)return [u*a/at,u*(2*v*a+u*b)/at];
  return [(v*v*a+2*u*v*b+u*u-at)/(1-at),(v*b+u-at)/(1-at)];
}

function outsideCurve(curve,x,y,left){
  const [a,b,c,d]=handles(curve);
  const u=Array.isArray(curve)?bezierParameter(x,a,c):x;
  const [x1,x2]=splitAxis(a,c,u,x,left);
  const [y1,y2]=splitAxis(b,d,u,y,left);
  const result=[x1,y1,x2,y2];
  if(!curveValid(result))throw Error('原曲线无法用单段时间柄保形，请选已有键作为边界');
  return result;
}

function boundary(keys,time,left,ease,precision){
  const clock=t=>clockTime(t,precision);
  const t=clock(time),[i,j,y]=trackSegment(keys,t,ease,precision);
  const [start,a,authored]=keys[i],curve=authored??ease;
  if(clock(start)===t)return [];
  if(i===j)return [[time,a,curve]];
  const [end,b]=keys[j],value=a+(b-a)*y;
  if(a===b||curve==='linear'||curve==='step'||curve==='inverseStep')return [[time,value,curve]];
  const cut=outsideCurve(curve,(t-clock(start))/(clock(end)-clock(start)),y,left);
  return left?[[start,a,cut],[time,value,curve]]:[[time,value,cut]];
}

// Mixing partners and additive or multiplicative clips sample the original
// decimal key times. Their editable keys still share the parameter clock.
function guardClock(spec,prior,channel,rule){
  const {timePrecision}=channel;
  const raw=rule&&(rule.mode!=='override'||rule.partner?.keys===prior);
  const precision=raw?undefined:timePrecision;
  const edges=spec.guard.map((time,i)=>{
    if(precision==='float32')return inwardTime32(time,i===0);
    if(timePrecision==='float32'&&prior.some(([t])=>t!==time&&Math.fround(t)===Math.fround(time)))
      throw Error('边界与既有键共用同一单精度时刻，请选原键的秒数');
    return time;
  });
  return {precision,edges};
}

export function guardRows(spec,prior,channel,rows,{property,owner,id,path}){
  if(spec.guard===undefined)return [];
  try{
    if(!prior?.length)throw Error('需要已有键的轨道');
    if(channel.repeat)throw Error('循环参数请在原键处分段改动');
    if(property&&(channel.kind!=='bone'||!['x','y','angle'].includes(channel.channel)))
      throw Error('只支持普通参数和骨骼 x、y、angle');
    const clock=t=>clockTime(t,channel.timePrecision);
    if(spec.guard[1]>owner.duration||property&&clock(spec.guard[0])<clock(prior[0][0]))throw Error('边界超出轨道可用时间');
    const rule=!property&&spec.clip&&owner.mix?.channels[id];
    const {precision,edges:[lo,hi]}=guardClock(spec,prior,channel,rule);
    if(rows.some(([t])=>clock(t)<=clock(lo)||clock(t)>=clock(hi)))
      throw Error('修改的键须严格落在两个保护时刻之间');
    const ease=property?'linear':'smooth';
    return [...boundary(prior,lo,true,ease,precision),...boundary(prior,hi,false,ease,precision)];
  }catch(error){
    throw Object.assign(Error(path+' 的 keys.guard '+error.message),{at:'keys.guard'});
  }
}
