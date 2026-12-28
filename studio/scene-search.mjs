import {actorModel,actorTime,shotStart} from './scene-model.mjs';
import {layerPlacement} from './motion-layers.mjs';
import {shotRanges} from './scene-sequence.mjs';
import {fieldsOnly,sceneIndex,sceneTrack} from './scene-recipe.mjs';

const kinds=['shot','actor','clip','overlay','layer','caption','cue'];
const seconds=(frame,fps)=>Number((frame/fps).toFixed(6));

function span(film,start,end){
  return {frames:[start,end],seconds:[seconds(start,film.fps),seconds(end,film.fps)]};
}

function shotIds(film,start,end){
  const hits=[];
  for(const area of shotRanges(film)){
    if(area.start>=end)break;
    if(area.end>start)hits.push(area.index);
  }
  return hits;
}

function excerpt(text,needle){
  const at=text.toLowerCase().indexOf(needle),first=Math.max(0,at-16);
  return (first?'…':'')+text.slice(first,first+72)+(first+72<text.length?'…':'');
}

function timed(film,shot,kind,index,row,base,needle){
  const start=base+row.start,end=base+row.end;
  const scope=shot===undefined?{shots:shotIds(film,start,end)}:{shot};
  if(scope.shots?.length>8){
    scope.shotCount=scope.shots.length;
    scope.shots=scope.shots.slice(0,8);
  }
  const data=kind==='caption'?{text:needle?excerpt(row.text,needle):row.text}:{sound:row.sound};
  return {kind,...scope,[kind]:index,...data,...span(film,start,end)};
}

// Advance to the next scheduling boundary, but decide membership on the same
// sampled actor clock used by the renderer, including a held final pose.
function* layerRanges(actor,clip,layer,duration,fps){
  const length=actor.end-actor.start;
  if(!layer.enabled||!layer.weight)return;
  if(layer.start===0&&layer.end===duration){yield [0,length];return;}
  let first;
  for(let i=0;i<length;){
    const time=actorTime(actor,i/fps,duration);
    const active=layerPlacement(layer,clip,time,duration)!==null;
    if(active&&first===undefined)first=i;
    if(!active&&first!==undefined){yield [first,i];first=undefined;}
    if(!actor.loop&&time>=layer.end)break;
    if(actor.loop&&Number.isInteger(actor.rate/(fps*duration)))break;
    let wait=layer.start-time;
    if(active)wait=layer.end-time;
    else if(wait<=0)wait+=duration;
    i+=Math.max(1,Math.floor(wait*fps/actor.rate));
  }
  if(first!==undefined)yield [first,length];
}

function* actorHits(film,shot,actor,index,base,match,actorsOnly){
  const start=base+actor.start,ref={shot,actor:index,model:actor.model};
  if(match('actor',actor.name,actor.model))
    yield {kind:'actor',...ref,name:actor.name,...span(film,start,base+actor.end)};
  if(actorsOnly)return;
  const {animation}=actorModel(film,actor);
  for(const layer of animation.layers??[]){
    const clip=animation.clips?.find(c=>c.id===layer.clip);
    if(!clip)throw Error('角色 '+actor.model+' 缺少动作 '+layer.clip);
    const selected=actor.clip&&layer===animation.layers.at(-1);
    const kind=selected?(actor.overlay?'overlay':'clip'):'layer';
    if(!match(kind,clip.id,clip.label,clip.performance?.uri,selected?null:layer.id))continue;
    for(const [a,b] of layerRanges(actor,clip,layer,animation.duration,film.fps)){
      const owner=selected?{}:{layer:layer.id};
      yield {kind,...ref,...owner,clip:clip.id,frame:a,...span(film,start+a,start+b)};
    }
  }
}

function* search(film,only,kind,needle){
  const match=(type,...labels)=>(!kind||type===kind)&&labels.some(s=>typeof s==='string'&&s.toLowerCase().includes(needle));
  const from=only===undefined?0:shotStart(film,only),to=only===undefined?Infinity:from+film.shots[only].frames;
  function* tracks(owner,base,shot){
    const included=row=>shot!==undefined||row.start<to&&row.end>from;
    for(const [index,row] of (owner.captions??[]).entries())
      if(included(row)&&match('caption',row.text))yield timed(film,shot,'caption',index,row,base,needle);
    for(const [index,row] of (owner.audio??owner.music??[]).entries()){
      if(!included(row))continue;
      const sound=film.sounds.find(s=>s.id===row.sound);
      if(match('cue',row.sound,sound?.name))yield timed(film,shot,'cue',index,row,base,needle);
    }
  }
  for(const {index,shot,start} of shotRanges(film)){
    if(only!==undefined&&only!==index)continue;
    if(match('shot',shot.name))yield {kind:'shot',shot:index,name:shot.name,...span(film,start,start+shot.frames)};
    if(!['shot','caption','cue'].includes(kind))for(const [i,actor] of shot.actors.entries())
      yield* actorHits(film,index,actor,i,start,match,kind==='actor');
    yield* tracks(shot,start,index);
  }
  yield* tracks(film,0);
}

export function findScene(film,focus){
  fieldsOnly(focus,['find','kind','shot','limit','cursor']);
  const {find,kind,limit=6,cursor=0}=focus;
  if(typeof find!=='string'||!find.trim())throw Error('find 需要非空关键词');
  if(kind!==undefined&&!kinds.includes(kind))throw Error('kind 可用 '+kinds.join(' '));
  if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isInteger(limit)||limit<1||limit>12)
    throw Error('cursor 需要非负整数，limit 需要 1 到 12 的整数');
  const only=focus.shot===undefined?undefined:sceneIndex(film.shots,focus.shot,'幕');
  const matches=[];
  let count=0;
  for(const item of search(film,only,kind,find.trim().toLowerCase())){
    if(count++<cursor)continue;
    if(matches.length===limit)return {matches,next:cursor+limit};
    matches.push(item);
  }
  return {matches};
}

export function captionDetail(film,focus){
  fieldsOnly(focus,['shot','caption']);
  const {shot,base,list}=sceneTrack(film,focus.shot,'caption');
  const index=sceneIndex(list,focus.caption,'字幕');
  return timed(film,shot,'caption',index,list[index],base,'');
}
