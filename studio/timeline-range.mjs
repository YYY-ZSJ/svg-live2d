import {timelineOwner} from './motion-owner.mjs';
import {near} from './motion-key-shift.mjs';
import {keyTime,keyCurve,canEase,defaultEase,timelineRows,matchRow,rowChanges} from './timeline-rows.mjs';
import {rangeClock,rangeSelection,resizeChanges} from './timeline-timing.mjs';
import {valueTransfer} from './timeline-transfer.mjs';
import {reverseCurve} from './value-curve.mjs';

export {keyTime,timelineRows};

function convertKeys(rig,{row,source},dest,cmd,clock,ids){
  const convert=valueTransfer(rig,row,dest,cmd);
  return source.map((k,i)=>{
    const t=clock.convert(keyTime(k));
    if(row.type==='events'){
      let id=k.id,n=1;
      if(cmd.copy)while(ids.has(id))id=k.id+'-copy-'+n++;
      ids.add(id);
      return {...k,time:t,id};
    }
    let curve=keyCurve(k);
    if(cmd.reverse)curve=i?reverseCurve(keyCurve(source[i-1])??defaultEase(row)):keyCurve(source.at(-1));
    if(cmd.curve!==undefined&&canEase(row))curve=cmd.curve??undefined;
    if(row.type==='material'){
      const key={...k,at:t};
      if(curve===undefined)delete key.curve;else key.curve=curve;
      return key;
    }
    const next=[t,convert(k[1])];
    if(curve!==undefined)next.push(curve);
    return next;
  });
}

function mergeKeys(rig,group,dest,cmd,clock){
  const moved=new Set(cmd.copy?[]:group.source),events=dest.type==='events';
  const retained=dest.keys.filter(k=>!moved.has(k));
  const incoming=convertKeys(rig,group,dest,cmd,clock,new Set(events?retained.map(k=>k.id):[]));
  const sorted=[...retained,...incoming].sort((a,b)=>keyTime(a)-keyTime(b));
  if(events)return sorted;
  const fresh=new Set(incoming),keys=[];
  for(const k of sorted){
    const last=keys.at(-1);
    if(last){
      const t=keyTime(k),s=keyTime(last);
      const both=fresh.has(last)&&fresh.has(k);
      const same=dest.record?.timePrecision==='float32'?Math.fround(t)===Math.fround(s):t===s||!both&&near(t,s);
      if(same&&(fresh.has(last)||fresh.has(k))){
        if(!cmd.replace||both)throw Error(dest.label+' 在 '+t+' 秒有冲突的关键帧');
        if(fresh.has(k))keys[keys.length-1]=k;
        continue;
      }
    }
    keys.push(k);
  }
  return keys;
}

export function planRange(model,cmd,fragment){
  const src=fragment?{owner:fragment}:timelineOwner(model,cmd.clip);
  const dst=timelineOwner(model,cmd.targetClip??cmd.clip);
  const {rows,resize,copy,target,targets}=cmd;
  const duration=resize?cmd.end:dst.owner.duration;
  const clock=rangeClock(cmd,src.owner.duration,duration);
  const all=timelineRows(src.owner),groups=rangeSelection(all,cmd,clock);
  if(!copy&&(target||targets||src.owner!==dst.owner))throw Error('跨轨或跨片段粘贴需要选择复制');
  if(target&&(targets||groups.length!==1))throw Error('单轨粘贴需要一条有键的源轨和一条目标轨');
  if(resize&&rows&&rows.length!==all.length)throw Error('同步修改时长需要勾选全部轨道');
  const destinations=src.owner===dst.owner?all:timelineRows(dst.owner);
  const used=new Set(),outputs=[];
  for(const group of groups){
    const {row}=group,requested=target||targets?.[row.id];
    const match=matchRow(destinations,row,requested);
    const dest=match??{...row,keys:[],rule:dst.owner.mix?.channels[row.target]};
    if(row.channel==='offsets'&&row.target===dest.target&&row.record.topology!==dest.record.topology)
      throw Error('复制后目标拓扑发生变化，请先迁移变形轨 '+row.target);
    if(used.has(dest.id))throw Error('不可向同一轨同时写入多组键 '+dest.id);
    used.add(dest.id);
    const keys=mergeKeys(model.rig,group,dest,cmd,clock);
    if(keyTime(keys.at(-1))>duration)throw Error('关键帧超出目标时长 '+dest.label);
    outputs.push({row:dest,keys,create:!match});
  }
  const changes=rowChanges(model,dst,outputs);
  if(resize)changes.push(...resizeChanges(model,src,cmd,clock));
  return changes;
}
