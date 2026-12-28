import {clockTime} from './value-curve.mjs';
import {motionEventsBetween} from './motion-events.mjs';
import {externalId} from './interop-spine-tracks.mjs';
import {bakeIssue,eventOccurrences} from './interop-asset-bake-plan.mjs';
import {maxJson} from './interop-asset-file.mjs';

const issue=(reason,hint)=>bakeIssue('events',reason,hint);

// Two mathematically simultaneous passes can differ in their last double
// digit. Ask the transport whether a point query would return them together.
function simultaneous(a,b){
  if(a===b)return true;
  const animation={duration:Math.max(a,b),loop:false,events:[{time:a}]};
  return motionEventsBetween({animation},b,b,{includeStart:true}).length>0;
}

function schedule(model){
  let hits;
  try{hits=eventOccurrences(model);}
  catch(e){throw issue(e.message,'请缩短主轴或减少片段的循环次数');}
  if(!hits.length)throw issue('主轴没有可触发的事件','请用 asset 工程 events 核对首个触发时刻、启用状态和 eventMinWeight');
  const sizes=new Map();
  let total=0;
  for(const {key} of hits){
    if(!sizes.has(key))sizes.set(key,Buffer.byteLength(JSON.stringify([key.name,key.payload])));
    total+=sizes.get(key);
    if(total>maxJson)throw issue('循环事件的载荷超过文件上限','请缩短主轴或精简重复载荷');
  }
  return hits;
}

function shifted(event,tick,report,snap){
  const shift=tick-event.at;
  if(!shift)return;
  if(!snap)throw bakeIssue('snapSteps','事件「'+event.name+'」从主轴 '+event.at+' 秒移至单精度时刻 '+tick,
    '请先核对事件和换图的先后，可显式设 bake.snapSteps:true 预演偏移');
  report.eventSnapped++;
  if(shift<0)report.eventEarlier++;
  if(Math.abs(shift)>report.eventMaxShift)Object.assign(report,{eventMaxShift:Math.abs(shift),
    eventSourceTime:event.at,eventSnappedTime:tick,eventWorst:event.name});
}

// Tracks left on the master still play beside the flattened events. Direct
// keys are rounded by the reader even when their own bake was not requested.
export function checkDirectEvents({rig,animation},changes,rows,selected){
  function check(time,precision,target,field){
    const hit=changes.get(Math.fround(time)),at=clockTime(time,precision);
    if(hit&&!simultaneous(hit.source,at))
      throw issue(hit.label+' @ '+hit.source+' 与保留的主轴键「'+target+'」 @ '+at+' 会在单精度下合并',
        '请错开或对齐两个时刻，或同时启用 bake.'+field+' 核对实际切换');
  }
  for(const row of rows){
    if(row.kind!=='slot'&&row.kind!=='order')continue;
    for(const [i,[time,value]] of row.keys.entries())
      if(!i||value!==row.keys[i-1][1])check(time,row.timePrecision,row.target,row.kind+'s');
  }
  for(const {id,parameter} of rig.slots??[]){
    if(!parameter||selected?.has(id)||!animation.tracks[parameter])continue;
    const start=rows.find(r=>r.kind==='slot'&&r.target===id)?.keys[0][0]??Infinity;
    const keys=animation.tracks[parameter];
    for(let i=1;i<keys.length&&keys[i][0]<start;i++)
      if(keys[i-1][2]==='step'&&keys[i-1][1]!==keys[i][1])
        check(keys[i][0],rig.parameters[parameter].timePrecision,id,'slots');
  }
}

export function bakeEvents(model,{snapSteps}){
  const end=Math.fround(model.animation.duration);
  if(!Number.isFinite(end)||end<=0)throw issue('主轴时长不能用 Spine 单精度时钟表示','请核对主轴时长和时间单位');
  const hits=schedule(model),layers=new Set(),events=[],changes=new Map(),losses=[];
  const report={eventKeys:hits.length,eventCoincident:0,eventSnapped:0,eventEarlier:0,eventMaxShift:0};
  let previous,rekeyed=0;
  for(const hit of hits){
    const {name,key,at}=hit,tick=Math.fround(at),prior=changes.get(tick);
    if(prior){
      if(!simultaneous(prior.source,at))throw issue('单精度时钟会合并'+prior.label+' @ '+prior.source+' 和事件「'+name+'」 @ '+at,
        '请将事件错开到不同单精度时刻，或明确设置为主轴同刻事件');
      report.eventCoincident++;
    }else{
      if(previous&&(tick<previous.tick||simultaneous(previous.at,at)))
        throw issue('事件「'+name+'」在 '+at+' 秒的同刻顺序无法保留','请对齐原片段的事件键和层入口');
      changes.set(tick,{label:'事件「'+name+'」',source:at,field:'events'});
    }
    shifted(hit,tick,report,snapSteps);
    const id=externalId('SpineEvent',String(events.length),name);
    if(hit.layer)layers.add(hit.layer);
    if(hit.layer||key.id!==id)rekeyed++;
    events.push({...key,id,time:tick});
    previous={at,tick};
  }
  report.eventLayers=layers.size;
  const sources=new Set(model.animation.clips?.filter(c=>c.events?.length).map(c=>c.id));
  const silent=model.animation.layers?.filter(l=>l.enabled&&l.weight&&sources.has(l.clip)&&!layers.has(l.id));
  if(silent?.length)Object.assign(report,{eventSilentLayers:silent.length,firstSilentLayer:silent[0].id});
  if(report.eventSnapped)losses.push('单精度时钟对齐 '+report.eventSnapped+' 次事件，其中提前 '+report.eventEarlier+
    ' 次，最大偏移 '+report.eventMaxShift+' 秒，事件「'+report.eventWorst+'」');
  if(rekeyed)losses.push('主轴 '+rekeyed+' 个事件键重新编号，片段来源、层与播放方向仍在原工程中');
  return {events,changes,report,losses};
}
