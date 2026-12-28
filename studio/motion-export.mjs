import {bakeGrid,bakeProbes,checkHz,crossing,reductionShare} from './bake-grid.mjs';
import {recordedClip} from './motion-bake.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {clockTime} from './value-curve.mjs';
import {directPlayback,neighbor,reverseProbes,spliceRecording,withPlateaus} from './motion-splice.mjs';

// Bound retained probes, as for interchange baking. Unmixed tracks never enter this grid.
const maxFrames=65534,maxValues=1024*1024,refinementLimit=10;
const channelHint='选择有主轴键或已启用混合层的参数。完整分层与历史请保存工程';

function issue(field,message,hint=channelHint){
  return Object.assign(Error(message),{at:field?'motion.'+field:'motion',hint});
}

function request(options){
  if(!options||typeof options!=='object'||Array.isArray(options))throw issue('','motion 需要对象','可省略请求或指定 channels、tolerance');
  for(const key of Object.keys(options))if(!['channels','tolerance'].includes(key))
    throw issue(key,'未知动作导出选项 '+key,'可选 channels 和 tolerance');
  const {channels,tolerance=.0001}=options;
  if(channels!==undefined&&(!Array.isArray(channels)||!channels.length||
      channels.some(id=>typeof id!=='string'||!id)||new Set(channels).size!==channels.length))
    throw issue('channels','channels 需要非空且无重复的参数名列表');
  if(!Number.isFinite(tolerance)||tolerance<=0)throw issue('tolerance','tolerance 需要正数','按原生参数单位给出误差上限');
  return {channels,tolerance};
}

function pendulumLoss(animation,layers){
  const previewLimit=3,idLimit=32;
  const names=layers.slice(0,previewLimit).map(layer=>layer.id.length<=idLimit?
    '「'+layer.id+'」':'主轴第 '+(animation.layers.indexOf(layer)+1)+' 层');
  const count=layers.length>previewLimit?'（共 '+layers.length+' 层）':'';
  return '合层导出不保留'+names.join('、')+count+'的 drivePendulums:false 设置。回放时这些动作可能重新带动摆链，请保留带混合层的工程。';
}

function select({animation,rig},channels){
  const tracks=new Map(Object.entries(animation.tracks).map(([id,keys])=>[id,{keys,parts:[]}]));
  const layers=(animation.layers??[]).filter(l=>l.enabled&&l.weight>0);
  const isolated=[],selected=channels&&new Set(channels);
  const owners=new Set([animation]);
  const clips=new Map(animation.clips?.map(c=>[c.id,c]));
  for(const layer of layers){
    const clip=clips.get(layer.clip);
    owners.add(clip);
    if(layer.drivePendulums===false&&Object.keys(clip.tracks).some(id=>!selected||selected.has(id)))isolated.push(layer);
    const full=layer.start===0&&layer.end===animation.duration;
    const forward=full&&directPlayback(layer,clip),reverse=full&&directPlayback(layer,clip,true);
    // A full override replaces earlier contributions only on the channels it owns.
    for(const [id,keys] of Object.entries(clip.tracks)){
      const p=rig.parameters[id];
      if(!p.repeat&&(forward||reverse&&!p.timePrecision))tracks.set(id,{keys,parts:[],reverse});
      else{
        if(!tracks.has(id))tracks.set(id,{parts:[]});
        tracks.get(id).parts.push({layer,clip,keys});
      }
    }
  }
  const ids=channels??[...tracks.keys()];
  if(!ids.length)throw issue('channels','没有可导出的参数轨');
  for(const id of ids){
    if(!Object.hasOwn(rig.parameters,id))throw issue('channels','找不到参数 '+id);
    if(!tracks.has(id))throw issue('channels','参数 '+id+' 没有主轴或活动层的键');
  }
  const losses=[];
  const any=check=>[...owners].some(check);
  if(any(o=>o.propertyTracks?.length||o.materials?.length))losses.push('不含骨骼、材质及其他直接属性轨');
  if(any(o=>o.events?.length))losses.push('不含时间轴事件');
  if(any(o=>['audio','wav-envelope'].includes(o.performance?.kind)))losses.push('不含声音与混音设置');
  if(rig.parameterDrivers?.length||rig.sliders?.length||rig.pendulums?.length)
    losses.push('导出驱动前的参数，映射、滑块与摆链由目标工程求值');
  if(isolated.length)losses.push(pendulumLoss(animation,isolated));
  return {ids,tracks,layers,losses};
}

// Keep the original clip clocks and blending rules. Unrelated keys must not consume the sample budget.
function scope({rig,pose,animation},channels,layers){
  const keep=new Set(channels);
  const pick=tracks=>Object.fromEntries(Object.entries(tracks).filter(([id])=>keep.has(id)));
  function selectedMix(mix){
    if(!mix)return;
    const channels=pick(mix.channels);
    const effects=Object.values(channels).filter(rule=>rule.effect).map(rule=>[rule.effect,mix.effects[rule.effect]]);
    return {...mix,channels,effects:Object.fromEntries(effects)};
  }
  const clips=animation.clips.map(({id,duration,mix,tracks})=>({id,duration,mix:selectedMix(mix),tracks:pick(tracks)}))
    .filter(c=>Object.keys(c.tracks).length);
  const used=new Set(clips.map(c=>c.id));
  const base=Object.fromEntries(channels.map(id=>{
    const p=rig.parameters[id];
    return [id,pose[id]??p.default??Math.max(p.min,Math.min(0,p.max))];
  }));
  return {rig,pose:base,animation:{duration:animation.duration,tracks:pick(animation.tracks),clips,
    layers:layers.filter(l=>used.has(l.clip))}};
}

// A guard inserted for a possible jump can also cover a continuous short fade.
// Remove the hold only if its one-sided limit meets the edge but the other end does not.
function checkHold(model,a,b,channels,budget){
  const [edge,other]=a.hold==='step'?[b,a]:[a,b];
  const time=neighbor(edge.time,other.time),near=sampleAuthoredMotion(model,time);
  const matches=frame=>channels.every(id=>Math.abs(near[id]-frame.pose[id])<=budget);
  if(matches(edge)&&!matches(other))delete a.hold;
  return time;
}

// A short fade can fit entirely between regular probes. A clamped parameter
// can also have a sharp corner where no authored key exists.
function corners(model,frames,channels,maxSamples,budget){
  const times=new Set();
  function add(t){
    times.add(t);
    if(times.size>maxSamples)throw issue('','额外拐点超过采样预算','请减少通道或缩短动作');
  }
  for(const layer of model.animation.layers){
    function fades({fadeIn,fadeOut}){
      if(fadeIn)add(layer.start+fadeIn);
      if(fadeOut)add(layer.end-fadeOut);
    }
    fades(layer);
    const clip=model.animation.clips.find(c=>c.id===layer.clip);
    for(const rule of Object.values(clip.mix?.channels??{})){
      fades(rule);if(rule.partner)fades(rule.partner);
    }
  }
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1],b=frames[i];
    if(a.hold)add(checkHold(model,a,b,channels,budget));
    for(const id of channels){
      const p=model.rig.parameters[id];
      if(p.repeat||a.pose[id]===b.pose[id])continue;
      for(const limit of [p.min,p.max]){
        const start=a.pose[id]===limit;
        if(start===(b.pose[id]===limit))continue;
        const before=t=>(sampleAuthoredMotion(model,t)[id]===limit)===start;
        if(!before(neighbor(a.time,b.time))||before(neighbor(b.time,a.time)))continue;
        add(crossing(a.time,b.time,before));
      }
    }
  }
  return [...times].sort((a,b)=>a-b);
}

function* probes(frames,extra){
  yield* bakeProbes(frames);
  let left=0;
  for(const time of extra){
    while(frames[left+1]?.time<=time)left++;
    if(frames[left].time<time&&time<frames[left+1]?.time)yield {time,left};
  }
}

function compare(source,candidate,frames,channels,tolerance,extra=[]){
  const tracks=JSON.parse(JSON.stringify(candidate));
  const target={...source,animation:{duration:source.animation.duration,tracks}};
  const result={tracks,samples:frames.length,maxError:0,checks:0},points=new Map();
  let worst;
  for(const {time,left} of probes(frames,extra)){
    const pose=sampleAuthoredMotion(source,time),actual=sampleAuthoredMotion(target,time);
    result.checks++;
    for(const id of channels){
      const error=Math.abs(pose[id]-actual[id]);
      if(!Number.isFinite(error))throw issue('channels','无法回读参数 '+id);
      if(error>result.maxError){result.maxError=error;worst={id,time};}
      if(error<=tolerance||left===undefined||error<=(points.get(left)?.error??0))continue;
      points.set(left,{error,time,pose});
    }
  }
  return {result,points,worst};
}

function refine(frames,points,precision){
  const before=frames.length,clock=t=>clockTime(t,precision);
  for(const [i,{time,pose}] of points){
    const previous=frames[i];
    if(clock(time)<=clock(previous.time)||clock(time)>=clock(frames[i+1].time))continue;
    // Refine the continuous side of a cut without smoothing across the cut itself.
    const point={time,pose};
    if(previous.hold==='step'){point.hold='step';delete previous.hold;}
    frames.push(point);
  }
  if(frames.length===before)return false;
  frames.sort((a,b)=>a.time-b.time);
  return true;
}

function bake(model,channels,tolerance){
  const maxSamples=Math.min(maxFrames,Math.floor(maxValues/channels.length));
  const plan={from:0,to:model.animation.duration,fps:60,protectChanges:true,channels,maxSamples};
  if(Math.floor(plan.to*Math.max(plan.fps,checkHz))+1>maxSamples)
    throw issue('','当前混合需要整段烘焙，超过 '+maxSamples+' 个采样点',
      '请缩短主轴、只选可直接保留或线性修补的通道，或保存完整工程');
  const precision=channels.some(id=>model.rig.parameters[id].timePrecision==='float32')?'float32':undefined;
  const grid=withPlateaus(model.animation,bakeGrid(model,plan),precision,maxSamples);
  const frames=Array.from(grid,p=>({...p,pose:sampleAuthoredMotion(model,p.time)}));
  const budget=tolerance*reductionShare,extra=corners(model,frames,channels,maxSamples,budget);
  for(let pass=0;pass<=refinementLimit;pass++){
    const clip=recordedClip({rig:model.rig,animation:{}},{...plan,id:'mixed',frames,tolerance:budget});
    const {result,points,worst}=compare(model,clip.tracks,frames,channels,budget,extra);
    if(result.maxError<=budget)return result;
    if(pass===refinementLimit||frames.length+points.size>maxSamples||!refine(frames,points,precision))
      throw issue('tolerance',worst.id+' 在 '+worst.time+' 秒回读误差 '+result.maxError+' 超过探针预算 '+Number(budget.toPrecision(8)),
        '请检查阶跃与时钟精度、调整 tolerance 或保存完整工程');
  }
}

function splice(model,id,row,layers,tolerance){
  const {duration}=model.animation;
  const part=spliceRecording(model.rig.parameters[id],row,duration,maxFrames);
  if(!part)return;
  const source=scope(model,[id],layers);
  const probes=row.reverse?reverseProbes(part.frames):undefined;
  return compare(source,{[id]:part.keys},part.frames,[id],tolerance,probes);
}

export function exportParameterMotion(model,options={}){
  const {channels,tolerance}=request(options);
  const {duration,loop=true}=model.animation;
  const {ids,tracks,layers,losses}=select(model,channels);
  const report={duration,loop,channels:ids.length,keys:0,copied:0,baked:0,samples:0,checks:0,maxError:0,tolerance,losses};
  const output=new Map(),mixed=[];
  let reverseIssue;
  function add(result){
    for(const [id,keys] of Object.entries(result.tracks))output.set(id,keys);
    report.samples+=result.samples;
    report.checks+=result.checks;
    report.maxError=Math.max(report.maxError,result.maxError);
  }
  try{
    for(const id of ids){
      const row=tracks.get(id);
      if(!row.reverse&&!row.parts.length){output.set(id,structuredClone(row.keys));report.copied++;continue;}
      const checked=splice(model,id,row,layers,tolerance);
      if(!checked||checked.result.maxError>tolerance){
        if(row.reverse&&!reverseIssue)reverseIssue=checked?
          id+' 反排在 '+checked.worst.time+' 秒的误差 '+checked.result.maxError+' 超过 '+tolerance:
          id+' 反排未通过原键、接缝或采样预算检查';
        mixed.push(id);
        continue;
      }
      add(checked.result);
      if(row.parts.length)report.spliced=(report.spliced??0)+1;
      if(row.reverse)report.reversed=(report.reversed??0)+1;
    }
    if(mixed.length)add(bake(scope(model,mixed,layers),mixed,tolerance));
  }catch(error){
    if(reverseIssue&&error.at==='motion')throw issue('',error.message,reverseIssue+'。'+error.hint);
    if(error.at)throw error;
    throw issue('',error.message,'请减少混合通道、缩短动作或保存完整工程');
  }
  report.baked=ids.length-report.copied;
  const rows=ids.map(id=>{
    const keys=output.get(id);
    if(!keys?.length)throw issue('channels','参数 '+id+' 没有有效的键');
    report.keys+=keys.length;
    return [id,keys];
  });
  return {data:{animation:{duration,loop,tracks:Object.fromEntries(rows)}},report};
}
