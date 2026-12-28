import {listSplice,removeValue,setValue} from './change-data.mjs';
import {timelineOwner} from './motion-owner.mjs';
import {keyTime,timelineRows} from './timeline-rows.mjs';
import {rangeSelection} from './timeline-timing.mjs';
import {planRange} from './timeline-range.mjs';

function selection(owner,items){
  if(!Array.isArray(items)||!items.length)throw Error('请先在关键帧表中选择要编辑的键');
  return rangeSelection(timelineRows(owner),{items});
}

// Copy values, not pointers into a live document. The resulting fragment has
// the native timeline shape and never contains writable document paths.
export function copyKeys(owner,items){
  const block={tracks:Object.create(null)};
  for(const {row,source} of selection(owner,items)){
    const {type,target,rule,record}=row;
    if(record)(block[row.path[0]]??=[]).push({...record,keys:source});
    else if(type==='events')block.events=source;
    else if(type==='effect'){
      const mix=block.mix??={channels:Object.create(null)};
      (mix.effects??=Object.create(null))[target]=source;
    }else{
      if(type==='param')block.tracks[target]=source;
      else block.tracks[target]??=[];
      if(!rule)continue;
      const mix=block.mix??={channels:Object.create(null)};
      const channel=mix.channels[target]??={};
      if(type==='param')channel.mode=rule.mode;
      else channel.partner={mode:rule.mode,keys:source};
    }
  }
  return structuredClone(block);
}

export function pasteKeys(model,{block,clip,time,replace=false}){
  if(!block||typeof block!=='object'||!Number.isFinite(time)||time<0)throw Error('粘贴时间或关键帧数据无效');
  block={tracks:{},...block};
  let from=Infinity,to=-Infinity;
  for(const row of timelineRows(block))for(const k of row.keys){
    const t=keyTime(k);
    from=Math.min(from,t);to=Math.max(to,t);
  }
  if(!Number.isFinite(from)||!Number.isFinite(to))throw Error('没有可粘贴的关键帧');
  const cmd={clip,from,to,start:time,end:time+(to-from),copy:true,replace};
  return planRange(model,cmd,{...block,duration:to});
}

export function removeKeys(model,{clip,items}){
  const {owner,path}=timelineOwner(model,clip);
  const changes=[],splices=[];
  for(const {row,source} of selection(owner,items)){
    const removed=new Set(source),keys=row.keys.filter(k=>!removed.has(k));
    const p=[...path,...row.path];
    if(keys.length||row.type==='events')changes.push(setValue(model,p,keys));
    else if(row.record){
      // Remove empty property/material tracks from the end so earlier paths remain stable.
      splices.unshift(listSplice(model,[...path,row.path[0]],row.path[1],1));
    }else if(row.type==='param'&&!row.rule?.partner)changes.push(removeValue(model,p));
    else throw Error(row.label+' 含联动设置，请至少保留一个键');
  }
  return [...changes,...splices];
}
