import {setValue} from './change-data.mjs';
import {near} from './motion-key-shift.mjs';
import {keyTime} from './timeline-rows.mjs';

export function frameNumber(t,fps){
  const n=t*fps,short=Number(n.toFixed(6));
  return near(n,short)&&near(t,short/fps)?short:n;
}

export function rangeClock(cmd,duration,limit){
  const {from,to,start=from,end,reverse}=cmd;
  if(![from,to,start,end].every(Number.isFinite)||from<0||from>to||to>duration&&!near(to,duration)||
    start<0||start>end||(from===to)!==(start===end))throw Error('请填写有效的源区间和目标区间');
  const rate=to===from?1:(end-start)/(to-from);
  function convert(t){
    const value=t<=from?(reverse?end:start):t>=to?(reverse?start:end):start+(reverse?to-t:t-from)*rate;
    return value>limit&&near(value,limit)?limit:value;
  }
  return {rate,convert,includes:t=>(t>=from||near(t,from))&&(t<=to||near(t,to))};
}

export const keyRef=(row,k)=>({row:row.id,time:keyTime(k),...(row.type==='events'?{event:k.id}:{})});
export const refId=({row,time,event})=>JSON.stringify([row,time,event]);
export function rangeSelection(all,{items,rows},clock){
  if(items&&rows)throw Error('请指定轨道或单独的键');
  const ids=items&&new Set(items.map(refId));
  if(ids&&(!ids.size||ids.size!==items.length))throw Error('请选择不重复的关键帧');
  const subset=rows??(items&&[...new Set(items.map(i=>i.row))]);
  const selected=subset?all.filter(r=>subset.includes(r.id)):all;
  if(!selected.length||subset&&selected.length!==subset.length)throw Error('请指定不重复的现有轨道');
  const groups=[];
  for(const row of selected){
    const source=row.keys.filter(k=>(!clock||clock.includes(keyTime(k)))&&(!ids||ids.delete(refId(keyRef(row,k)))));
    if(source.length)groups.push({row,source});
  }
  if(ids?.size)throw Error('所选关键帧已不存在或不在源区间内');
  if(!groups.length)throw Error('选区内没有关键帧');
  return groups;
}

export function resizeChanges(model,{owner,path},cmd,clock){
  const {from,to,start=from,end,clip}=cmd;
  if(!near(to,owner.duration)||from===to||start!==from||cmd.items||cmd.copy)
    throw Error('同步修改时长需要全部轨道一起调整末段，起帧保持不变');
  if(end===owner.duration)return [];
  const changes=[setValue(model,[...path,'duration'],end)];
  const timing=cmd.reverse?rangeClock({...cmd,reverse:false},owner.duration):clock;
  for(const [i,layer] of (model.animation.layers??[]).entries()){
    const p=['animation','layers',i];
    if(clip){
      if(layer.clip===clip&&layer.offset>from)changes.push(setValue(model,[...p,'offset'],timing.convert(layer.offset)));
      continue;
    }
    if(layer.end<=from)continue;
    if(layer.start<from)throw Error('混合层 '+layer.id+' 跨越区间起点，请缩放整段或先拆开图层');
    if(cmd.reverse)throw Error('翻转排布的片段请单独调整播放速度，保留放置范围');
    const place={...layer,start:timing.convert(layer.start),end:timing.convert(layer.end),rate:layer.rate/clock.rate,
      fadeIn:layer.fadeIn*clock.rate,fadeOut:layer.fadeOut*clock.rate};
    changes.push(setValue(model,p,place));
  }
  return changes;
}
