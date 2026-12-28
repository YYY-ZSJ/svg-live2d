import {ruleSections} from './interop-spine-constraints.mjs';
import {tintsDiffer} from './interop-spine-tint.mjs';

// Reserve all requested names first, including later clips. Only the active
// import is intentionally replaced by its directly edited master timeline.
export function clipNames(clips,meta,master,losses){
  const imported=new Map(meta?.clips?.map(({id,name})=>[id,name]));
  const names=new Map(),owners=new Map();
  for(const {id} of clips){
    const name=imported.get(id)??id;
    names.set(id,name);
    if(!owners.has(name)||imported.has(id))owners.set(name,id);
  }
  if(master!==undefined&&(master!==meta?.master||!imported.has(owners.get(master))))owners.set(master,null);
  const conflicts=[...names].filter(([id,name])=>owners.get(name)!==id);
  conflicts.sort(([a],[b])=>Number(imported.has(b))-Number(imported.has(a)));
  for(const [id,name] of conflicts){
    let n=2;
    while(owners.has(name+'_'+n))n++;
    const output=name+'_'+n;
    names.set(id,output);
    owners.set(output,id);
    losses.push('重名动作 '+id+' → '+output+'，'+name+' 保留给 '+(owners.get(name)??'主时间轴'));
  }
  return {names,renamed:conflicts.length};
}

export function reportReplacement(name,previous,current,requiredSlots,losses){
  if(!previous)return;
  const edited=[];
  const warn=kind=>losses.push(name+' 的同名片段'+kind+'被当前主时间轴替代');
  const changed=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
  if(tintsDiffer(previous.slots,current.slots))warn('槽位色键');
  const slots=new Set([...Object.keys(previous.slots??{}),...Object.keys(current.slots??{})]);
  const updated=id=>changed(previous.slots?.[id]?.attachment,current.slots?.[id]?.attachment);
  if(requiredSlots.some(({target})=>updated(target)))warn('附件切换');
  else if([...slots].some(updated))edited.push('附件切换');
  for(const [key,kind] of [['drawOrder','绘序'],['events','事件'],['attachments','变形']])
    if(changed(previous[key],current[key]))warn(kind);
  // Editing the active motion in place is supported without opting out of
  // requireClean. Still identify these edits in the compact export report.
  if(changed(previous.bones,current.bones))edited.push('骨轨');
  for(const key of ruleSections)if(changed(previous[key],current[key]))edited.push(key+' 约束');
  if(edited.length)return name+' / '+edited.join('、');
}

// In a Spine action the first array on each branch is the frame list.
// Stop there, without walking vertex buffers, curve controls or draw offsets.
function* timelines(node,path=[]){
  if(Array.isArray(node)){
    if(node.length)yield {keys:node,path};
  }else if(node&&typeof node==='object'){
    for(const [key,value] of Object.entries(node))yield* timelines(value,[...path,key]);
  }
}

export function durationOf(action){
  let end=0;
  for(const {keys} of timelines(action))for(const f of keys)
    if(Number.isFinite(f?.time))end=Math.max(end,f.time);
  // Studio must also fit the original double precision key and the rounded
  // position at which the 4.2 reader will switch to it.
  return Math.max(end,Math.fround(end));
}

function heldTrack(action){
  for(const track of timelines(action)){
    const [section,,channel]=track.path;
    if(section==='events'||section==='physics'&&channel==='reset')continue;
    const last=track.keys.at(-1);
    if(last.curve===undefined||last.curve==='stepped')return track;
  }
}

export function preserveTail(name,action,duration,report,losses,{partial,events,still}={}){
  const last=durationOf(action),end=Math.fround(last),goal=Math.fround(duration);
  // An imported zero-time pose uses a one-second Studio editing canvas.
  if(still&&!events&&!partial&&duration===1&&last===0)return;
  if(end===goal&&goal>0&&Number.isFinite(goal)){
    if(duration>last)losses.push(name+' 的末段 '+last+' 到 '+duration+' 秒在单精度时钟重合');
    return;
  }
  const track=!partial&&end<goal&&Number.isFinite(goal)&&heldTrack(action);
  if(track){
    const {keys,path}=track,frame=structuredClone(keys.at(-1));
    report.firstTail??=name+' / '+path.join('/')+' '+(frame.time??0)+' → '+duration+' 秒';
    report.tailHolds=(report.tailHolds??0)+1;
    frame.time=duration;
    // Retained physics curves can share a key array with the Studio file.
    const owner=path.slice(0,-1).reduce((item,key)=>item[key],action);
    owner[path.at(-1)]=[...keys,frame];
    const shift=Math.abs(goal-duration);
    if(shift>(report.tailMaxShift??0))Object.assign(report,{tailMaxShift:shift,tailTarget:name,tailSeconds:goal});
    return;
  }
  const message=name+' 最后一键在 '+end+' 秒，不能保留'+(events?'主轴':'动作')+' '+duration+' 秒时长';
  if(events)throw Object.assign(Error(message),{at:'asset.options.bake.events',
    hint:'请在片尾保留真实事件或动作键，或同时合入已有的 slots、orders、deforms、bones'});
  losses.push(message+(partial?'，请按需合入主轴图层':'，请核对原动作片尾键'));
}
