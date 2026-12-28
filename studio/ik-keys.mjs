import {channelsFor,constraintRest} from './animated-constraints.mjs';
import {propertyKey} from './control-key.mjs';
import {near} from './motion-key-shift.mjs';

export function ikPoseKeys(model,c,time,scope='all'){
  const channels=scope==='target'?['targetX','targetY']:scope==='mix'?['mix']:channelsFor(c);
  const commands=channels.map(k=>propertyKey(model,'constraint',c.id,k,time,constraintRest(c,k)));
  return {op:'batch',commands};
}

export function ikRamp(model,c,time,frames,fps,to){
  if(!Number.isInteger(frames)||frames<=0||!Number.isFinite(fps)||fps<=0)throw Error('请填写正整数帧数和有效帧率');
  const a=model.animation,end=time+frames/fps;
  if(end>a.duration&&!near(end,a.duration))throw Error('接管区间超出主时间轴');
  const from=c.mix??1;
  if(near(from,to))throw Error('当前权重已经为 '+to+'，请先指定起始值');
  const hasMix=clip=>clip?.propertyTracks?.some(r=>r.kind==='constraint'&&r.target===c.id&&r.channel==='mix');
  for(const layer of a.layers??[]){
    if(!layer.enabled||!layer.weight||layer.start>=end||layer.end<=time)continue;
    if(hasMix(a.clips.find(clip=>clip.id===layer.clip)))throw Error('区间内有片段控制 IK 权重 '+layer.clip);
  }
  const start=propertyKey(model,'constraint',c.id,'mix',time,from);
  const stop=propertyKey(model,'constraint',c.id,'mix',Math.min(end,a.duration),to);
  const row=start.op==='property-set'?start.value:a.propertyTracks.find(r=>r.id===start.id);
  const first=start.time??time,last=stop.time??Math.min(end,a.duration);
  if(row.keys.some(([t])=>t>first&&t<last))throw Error('区间内已有 IK 权重键，请缩短帧数或先调整已有键');
  const keys=row.keys.filter(([t])=>t<first||t>last);
  keys.push([first,from,'smooth'],stop.curve===undefined?[last,to]:[last,to,stop.curve]);
  keys.sort((a,b)=>a[0]-b[0]);
  return {op:'property-set',id:start.id,value:{...row,keys}};
}
