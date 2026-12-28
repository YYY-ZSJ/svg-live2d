import {scalarKeys} from './key-reduction.mjs';
import {bakeProbes,checkHz} from './bake-grid.mjs';
import {neutralTint,tintChannels} from './slot-tint.mjs';
import {propertySampler} from './property-sampler.mjs';
import {readSlotTint,readSlotTints} from './interop-spine-tint.mjs';
import {switchSource} from './interop-asset-spine-switch.mjs';
import {maxTintFrames,tintIssue,tintKnots} from './interop-asset-spine-tint-clock.mjs';

const byte=1/255,alphaLimit=1/1024,maxKeys=1024*1024,maxChecks=8*maxKeys;
const colorKeys=['rgb','rgb2','alpha'];
const fitLimit=key=>key==='alpha'?alphaLimit/2:byte*.375;

// Split nonlinear fades before 8-bit encoding. Keep both sides of a step
// together across channels, including alpha (stored on a separate timeline).
function fit(points,read,channels,id){
  const result=[points[0]],pending=points.slice(1).reverse();
  while(pending.length){
    const a=result.at(-1),b=pending.pop();
    let worst=1,split;
    if(!a.hold)for(let j=1;j<8;j++){
      const u=j/8,time=a.time+(b.time-a.time)*u,value=read(time);
      for(const c of channels){
        const error=Math.abs(value[c]-a.value[c]-(b.value[c]-a.value[c])*u)/fitLimit(c);
        if(error>worst){worst=error;split=Math.fround(time);}
      }
    }
    if(split===undefined)result.push(b);
    else{
      if(split<=a.time||split>=b.time)throw tintIssue(id,'在 '+a.time+' 秒附近的色值变化超出单精度时钟');
      pending.push(b,{time:split,value:read(split)});
    }
    if(result.length+pending.length>maxTintFrames)throw tintIssue(id,'拟合超过 '+maxTintFrames+' 个色键');
  }
  return result;
}

function sample(model,slot){
  const at=propertySampler({rig:{slots:[slot]},animation:model.animation}),base={...neutralTint,...slot.tint};
  return t=>({...base,...at(t).tints?.[slot.id]});
}

function planTint(model,slot,bake,clock,report){
  const {id}=slot,source=switchSource(model,{id,kind:'tint'}),read=sample(source,slot);
  const a=source.animation,channels=new Set();
  for(const owner of [a,...a.layers.map(l=>a.clips.find(c=>c.id===l.clip))])
    for(const r of owner.propertyTracks)channels.add(r.channel);
  const {anchors,outputTime,points}=tintKnots(source,id,read,clock,bake.snapSteps,report);
  const frames=fit(points,read,channels,id);
  const rows=[...channels].map(channel=>({kind:'tint',target:id,channel,timePrecision:'float32',
    keys:channel==='alpha'&&channels.size>1?scalarKeys(frames,f=>f.value.alpha,Number.EPSILON*4):
      frames.map(f=>[f.time,f.value[channel],f.hold??'linear'])}));
  return {id,rows,frames,read,anchors,outputTime,channels};
}

function readOutput(data,take,{id,channels},report){
  const slot={id},record=data.slots.find(s=>s.name===id),keys=take?.slots?.[id],losses=[],rows=[];
  if(!keys||!record)throw tintIssue(id,'的颜色轨未写出','请检查槽位的 regions、图集尺寸与原画绑定');
  readSlotTint(record,slot,losses);
  for(const type of colorKeys)if(keys[type]){
    readSlotTints('主轴',id,type,keys[type],rows,losses);
    report.tintKeys+=keys[type].length;
  }
  if(losses.length||[...channels].some(c=>!rows.some(r=>r.channel===c)))
    throw tintIssue(id,'的双色与透明度回读不完整 '+(losses[0]??''));
  return sample({animation:{duration:Infinity,propertyTracks:rows}},slot);
}

// Check the actual serialized curves, including hidden slots, before and
// exactly on each co-exported event, attachment and draw order change.
function verify(plan,replay,clock,report){
  const {id,frames,anchors,outputTime,channels,read}=plan;
  function check(time,out=outputTime(time)){
    if(++report.tintChecks>maxChecks)throw tintIssue(id,'颜色核对超出 '+maxChecks+' 次');
    const expected=read(time),actual=replay(out),raw=time===out?actual:replay(time);
    for(const c of tintChannels){
      const error=Math.abs(expected[c]-actual[c]),alpha=c==='alpha';
      if(error>(alpha&&channels.has(c)?alphaLimit:byte)||!Number.isFinite(error))
        throw tintIssue(id,'在 '+time+' 秒的 '+c+' 回读误差 '+error+' 超出'+(alpha?'透明度':'颜色')+'精度');
      if(error>Math.max(report.tintMaxError,report.alphaMaxError))
        Object.assign(report,{tintTarget:id,tintChannel:c,tintTime:time});
      const field=alpha?'alphaMaxError':'tintMaxError';
      report[field]=Math.max(report[field],error);
      report.tintRawError=Math.max(report.tintRawError,Math.abs(expected[c]-raw[c]));
    }
  }
  for(let i=0;i<anchors.at(-1)*checkHz;i++)check(i/checkHz);
  for(const t of anchors)check(t);
  for(const {time} of bakeProbes(frames))check(time);
  for(const {time,out} of clock.switches())check(time,out);
}

export function bakeTints(model,slots,bake,clock){
  const report={tintTargets:slots.length,tintKeys:0,tintChecks:0,tintMaxError:0,alphaMaxError:0,tintRawError:0,
    tintSnapped:0,tintMaxShift:0};
  const plans=[],rows=[],targets=new Set();
  let count=0;
  for(const slot of slots){
    const plan=planTint(model,slot,bake,clock,report);
    for(const row of plan.rows)count+=row.keys.length;
    if(count>maxKeys)throw tintIssue(slot.id,'混合色键超过 '+maxKeys+' 个分量');
    plans.push(plan);rows.push(...plan.rows);targets.add(slot.id);
  }
  function check(data,name,losses){
    for(const plan of plans)verify(plan,readOutput(data,data.animations[name],plan,report),clock,report);
    if(report.tintSnapped)losses.unshift('对齐 '+report.tintSnapped+' 次色键切换，最大偏移 '+report.tintMaxShift+
      ' 秒，原时钟误差 '+report.tintRawError);
    if(Math.max(report.tintMaxError,report.alphaMaxError)>1e-7)
      losses.unshift('槽位双色按 sRGB 8 位写出，透明度独立。抽检峰差 '+report.tintMaxError+' / '+report.alphaMaxError);
  }
  return {rows,targets,check,report};
}
