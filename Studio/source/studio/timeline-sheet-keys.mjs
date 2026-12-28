import {copyKeys} from './timeline-key-block.mjs';
import {matchingRows} from './timeline-sheet-view.mjs';
import {timelineRows,keyTime} from './timeline-rows.mjs';
import {boundsOf} from './timeline-gestures.mjs';
import {keyRef,refId,rangeClock} from './timeline-timing.mjs';
import {near} from './motion-key-shift.mjs';

function movedTimes(items,dt,duration){
  const {from,to}=boundsOf(items);
  const snap=t=>near(t,0)?0:near(t,duration)?duration:t;
  const start=snap(from+dt),end=snap(to+dt);
  if(start<0||end>duration)throw Error('移动后有关键帧超出片段范围');
  return {from,to,start,end};
}

export function adjacentKey({focus,active,time},step){
  const row=focus?.row;
  if(!row?.keys.length)return;
  const {keys}=row;
  const current=active?.row===row.id&&near(active.time,time)?
    keys.findIndex(k=>keyTime(k)===active.time&&(!active.event||active.event===k.id)):-1;
  const next=current>=0?keys[current+step]:step>0?
    keys.find(k=>keyTime(k)>=time):keys.findLast(k=>keyTime(k)<=time);
  return next&&keyRef(row,next);
}

export function sheetKeys(get,read,{select,submit,status,seek}){
  let clipboard,busy=false;
  const plot=get('plot');
  function remember(block,count){
    clipboard=block;
    get('paste').disabled=false;
    get('paste').title='在当前帧粘贴 '+count+' 个键 · Ctrl+V';
  }
  async function nudge(items,frames){
    const {fps,time,active,owner,clip,model}=read(),dt=frames/fps;
    if(!items.length)return seek(time+dt);
    const times=movedTimes(items,dt,owner.duration);
    const clock=rangeClock(times,owner.duration,owner.duration);
    const next=r=>({...r,time:clock.convert(r.time)});
    const command={op:'motion-range',clip,...times,items,expectRevision:model.revision};
    if(!await submit(command,false,next(active??items[0]).time))return;
    if(read().clip!==clip)return;
    const refs=items.map(next);
    select(new Map(refs.map(r=>[refId(r),r])),active?next(active):refs[0]);
  }
  async function edit(action,repeat){
    const {clip,owner,time,selected,model,channels,filter}=read();
    if(action==='prev'||action==='next'){
      const ref=adjacentKey(read(),action==='prev'?-1:1);
      if(!ref)return status(action==='prev'?'前面没有其他键':'后面没有其他键');
      return select(new Map([[refId(ref),ref]]),ref);
    }
    const items=[...selected.values()],expectRevision=model.revision;
    if(action==='earlier'||action==='later')return nudge(items,action==='earlier'?-repeat:repeat);
    if(action==='all'){
      const refs=channels.flatMap(({row})=>row.keys.map(k=>keyRef(row,k)));
      return select(new Map(refs.map(r=>[refId(r),r])),refs[0]);
    }
    if(action==='paste'){
      if(!clipboard)return status('请先在关键帧表中复制或剪切');
      if(filter){
        const rows=timelineRows(clipboard).filter(r=>r.keys.length);
        if(matchingRows(rows,filter).length!==rows.length)return status('粘贴包含筛选外的轨道，请先清除筛选');
      }
      return submit({op:'motion-keys-paste',clip,time,block:clipboard,replace:get('replace').checked,expectRevision},true);
    }
    if(!items.length)return status('请先在表中选择关键帧');
    const block=action!=='delete'&&copyKeys(owner,items);
    if(action!=='copy'&&!await submit({op:'motion-keys-remove',clip,items,expectRevision},true))return;
    if(block)remember(block,items.length);
    status(({cut:'已剪切',copy:'已复制',delete:'已删除'})[action]+' '+items.length+' 个键');
  }
  async function run(action,repeat=1){
    if(busy)return;
    busy=true;
    plot.focus({preventScroll:true});
    try{await edit(action,repeat);}catch(e){status(e.message);}
    finally{busy=false;}
  }
  const ctrl={c:'copy',x:'cut',v:'paste',a:'all'};
  const keys={'[':'prev',']':'next',ArrowLeft:'earlier',ArrowRight:'later',Delete:'delete',Backspace:'delete'};
  for(const key of ['cut','copy','paste','delete','earlier','later','prev','next'])get(key).onclick=()=>run(key);
  plot.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.altKey||e.isComposing)return;
    const action=e.ctrlKey||e.metaKey?ctrl[e.key.toLowerCase()]:keys[e.key];
    if(!action)return;
    e.preventDefault();
    if(!e.repeat||action==='earlier'||action==='later')run(action,e.shiftKey?10:1);
  });
  return ()=>{
    const empty=!read().selected.size;
    for(const key of ['cut','copy','delete'])get(key).disabled=empty;
  };
}
