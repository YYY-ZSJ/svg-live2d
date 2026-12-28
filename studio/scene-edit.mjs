import {overlap} from './scene-sequence.mjs';
import {checkFilm,frameRate,totalFrames,transformAt,newShot} from './scene-model.mjs';

export function nextId(rows,prefix){
  const taken=new Set(rows.map(r=>r.id));let i=1;
  while(taken.has(prefix+i))i++;
  return prefix+i;
}

// The document owns each heavy model, recording and bitmap once. Edits replace those entries.
function draft(film){
  const {models,sounds,groups,...timeline}=film;
  return {...structuredClone(timeline),models:models.slice(),sounds:sounds.slice(),
    groups:groups.map(g=>({...g,layers:g.layers.map(layer=>({...layer}))}))};
}

export function filmHistory(initial,limit=50){
  let current=checkFilm(initial);
  const undo=[],redo=[];
  function step(from,to){
    if(from.length){to.push(current);current=from.pop();}
    return current;
  }
  return {
    get film(){return current;},get canUndo(){return !!undo.length;},get canRedo(){return !!redo.length;},
    edit(change,validate){
      const next=draft(current);
      change(next);checkFilm(next);
      validate?.(next);
      undo.push(current);if(undo.length>limit)undo.shift();redo.length=0;
      current=next;return current;
    },
    undo:()=>step(undo,redo),redo:()=>step(redo,undo)
  };
}

export function writeKey(keys,at,values,curve='smooth'){
  const index=keys.findIndex(k=>k[0]===at),entry=[at,{...transformAt(keys,at),...values},curve];
  if(index<0){keys.push(entry);keys.sort((a,b)=>a[0]-b[0]);}
  else keys[index]=entry;
}
export function removeKey(keys,at){
  const index=keys.findIndex(k=>k[0]===at);
  if(index<0)throw Error('当前帧没有键');
  if(keys.length===1)throw Error('至少保留一帧');
  keys.splice(index,1);
}

function adaptEnd(rows,old,end){
  for(const row of rows){
    if(row.end===old)row.end=end;
    if(row.start>=row.end||row.end>end)throw Error('有片段超出新时长，请先调整入点或出点');
  }
}
export function resizeShot(film,index,frames){
  const shot=film.shots[index],oldTotal=totalFrames(film);
  if(shot.frames===frames)return;
  adaptEnd([...shot.actors,...shot.audio],shot.frames,frames);
  function shiftLast(keys,start=0){
    const last=keys.at(-1);
    if(keys.length>1&&last[0]===shot.frames-start-1)last[0]=frames-start-1;
  }
  shiftLast(shot.camera);
  for(const a of shot.actors)if(a.end===frames)shiftLast(a.keys,a.start);
  shot.frames=frames;
  adaptEnd(film.music,oldTotal,totalFrames(film));
}

export function setTransition(film,index,kind,frames){
  const previous=totalFrames(film),shot=film.shots[index];
  if(kind==='cut')delete shot.transition;
  else shot.transition={kind,frames};
  adaptEnd(film.music,previous,totalFrames(film));
}

export function reorderShot(film,index,action){
  const oldTotal=totalFrames(film),shots=film.shots;
  if(action==='insert'){
    shots.splice(index+1,0,newShot(film,'新幕 '+(shots.length+1)));index++;
  }else if(action==='copy'){
    const next=structuredClone(shots[index]);next.name+=' · 副本';
    shots.splice(index+1,0,next);index++;
  }else if(action==='delete'){
    if(shots.length===1)throw Error('至少保留一幕');
    shots.splice(index,1);index=Math.min(index,shots.length-1);
  }else{
    const to=index+(action==='up'?-1:1);
    if(to<0||to>=shots.length)return index;
    shots.splice(to,0,...shots.splice(index,1));index=to;
  }
  if(shots[0].transition){
    // When crossing the first cut keep its effect on that cut. Deleting the first shot removes it.
    if(action!=='delete')shots[1].transition=shots[0].transition;
    delete shots[0].transition;
  }
  adaptEnd(film.music,oldTotal,totalFrames(film));
  return index;
}

// Convert absolute boundaries once. Rounding a local duration at every cut accumulates drift.
export function rateFrame(frame,from,to){
  const value=frame*to/from;
  return Math.round(value+2*value*Number.EPSILON);
}

export function changeCanvas(film,width,height,rate){
  const fps=frameRate(rate),sx=width/film.width,sy=height/film.height,scale=Math.min(sx,sy);
  const at=n=>rateFrame(n,film.fps,fps);
  function timing(row,base){
    const first=at(base);
    row.start=at(base+row.start)-first;row.end=at(base+row.end)-first;
    if(row.end<=row.start)throw Error('帧率过低，区间不足一帧');
  }
  function keys(rows,first,end,zoom){
    const start=at(first);
    for(const key of rows){
      const [local,v]=key;
      key[0]=local>0&&first+local===end-1?at(end)-1-start:at(first+local)-start;
      v.x*=sx;v.y*=sy;v.scale*=zoom;
    }
  }
  function audio(rows,base,limit){
    for(const row of rows){
      timing(row,base);
      row.fadeIn=Math.min(limit,at(row.fadeIn));row.fadeOut=Math.min(limit,at(row.fadeOut));
    }
  }
  let base=0;
  for(const shot of film.shots){
    const start=base-overlap(shot);
    if(shot.transition)shot.transition.frames=at(base)-at(start);
    base=start;
    const end=base+shot.frames;
    shot.frames=at(end)-at(base);
    if(!shot.frames)throw Error(shot.name+' 在此帧率下不足一帧');
    keys(shot.camera,base,end,1);
    for(const actor of shot.actors){
      keys(actor.keys,base+actor.start,base+actor.end,scale);
      timing(actor,base);
    }
    audio(shot.audio,base,shot.frames);
    for(const cue of shot.captions??[])timing(cue,base);
    base=end;
  }
  for(const g of film.groups)for(const layer of g.layers){layer.x*=sx;layer.y*=sy;}
  audio(film.music,0,at(base));
  for(const cue of film.captions??[])timing(cue,0);
  Object.assign(film,{width,height,fps});
}
