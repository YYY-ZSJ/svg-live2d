import {materialCoefficients,materialTrack} from './material-model.mjs';
import {parameterTrack,parameterValue} from './parameter-cycle.mjs';
import {sampleTrack,discreteValue} from './value-curve.mjs';
import {sampleFinal} from './final-pose.mjs';
import {mixOffsets} from './deform-track.mjs';
import {limitConstraint} from './animated-constraints.mjs';
import {keyTime,keyCurve,canEase,defaultEase} from './timeline-rows.mjs';
import {near} from './motion-key-shift.mjs';

const colors=['乘红','乘绿','乘蓝','加红','加绿','加蓝','透明度'];
const local=['位置 X','位置 Y','旋转','缩放 X','缩放 Y','剪切'];
const matrix=['矩阵 a','矩阵 b','矩阵 c','矩阵 d','原点 X','原点 Y'];

export function components(row){
  if(row.type==='material')return colors;
  if(row.type==='final')return row.channel==='world'?matrix:local;
  if(row.channel==='offsets')return row.keys[0][1].flatMap((p,i)=>[i+' · ΔX',i+' · ΔY']);
  return [];
}
export function initialPart(row){
  if(row.type==='material')return 6;
  if(row.channel!=='offsets')return 0;
  // Open a sparse correction on its strongest displacement.
  let part=0,max=0;
  for(const [,points] of row.keys)points.forEach((p,i)=>{
    for(let k=0;k<2;k++)if(Math.abs(p[k])>max){max=Math.abs(p[k]);part=2*i+k;}
  });
  return part;
}

function sampler(model,row,part,keys){
  if(row.type==='material'){
    const at=materialTrack(row.keys);
    return t=>at(t)[part];
  }
  if(row.type==='final')return t=>sampleFinal(row.keys,row.channel,t)[part];
  if(!canEase(row))return t=>discreteValue(keys,t);
  if(row.type==='param'&&(!row.rule||row.rule.mode==='override')){
    const p=model.rig.parameters[row.target];
    return t=>parameterValue(p,parameterTrack(p,keys,t,'smooth',p.timePrecision));
  }
  const sample=t=>sampleTrack(keys,t,defaultEase(row),row.record?.timePrecision);
  if(row.type==='constraint')return t=>limitConstraint(row.channel,sample(t));
  if(row.type==='tint')return t=>Math.max(0,Math.min(1,sample(t)));
  if(row.type==='bone'&&['scale','scaleX','scaleY','shear'].includes(row.channel)){
    const values=keys.map(k=>k[1]),lo=Math.min(...values),hi=Math.max(...values);
    return t=>Math.max(lo,Math.min(hi,sample(t)));
  }
  return sample;
}

export function channelAt(model,row,part=initialPart(row)){
  if(row.type==='events')return {row,part};
  function value(k){
    if(row.type==='material')return materialCoefficients(k)[part];
    if(row.type==='final')return k[1][part];
    if(row.channel==='offsets')return k[1][part>>1][part%2];
    return k[1];
  }
  const keys=row.keys.map(k=>[keyTime(k),value(k),keyCurve(k)]);
  return {row,part,keys,sample:sampler(model,row,part,keys)};
}

export function channelCommand({row,part},clip,at,input){
  const current=row.keys.find(k=>near(keyTime(k),at));
  const time=current?keyTime(current):at,curve=current&&keyCurve(current);
  if(row.type==='param')return {op:'motion-key',clip,name:row.target,time,value:input,curve};
  if(!row.record)throw Error('此曲线可调速或编辑切线，逐键数值请在来源参数中修改');
  const id=row.record.id;
  if(row.type==='material'){
    const values=current?materialCoefficients(current):[...materialTrack(row.keys)(time)];
    values[part]=input;
    const value={multiply:values.slice(0,3),add:values.slice(3,6),alpha:values[6],curve};
    return {op:'material-key',id,clip,owner:clip?'clip':'master',at:time,value};
  }
  let value=input;
  if(row.type==='final'){
    value=[...(current?.[1]??sampleFinal(row.keys,row.channel,time))];
    value[part]=input;
  }else if(row.channel==='offsets'){
    value=current?structuredClone(current[1]):mixOffsets(null,row.keys,time,1,'override');
    value[part>>1][part%2]=input;
  }
  return {op:'property-key',id,clip,time,value,curve,...row.record.kind==='deform'&&{vertex:part>>1}};
}
