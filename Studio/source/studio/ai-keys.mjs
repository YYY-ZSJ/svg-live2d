import {keyLimits,updatedKey,selectedPartner} from './motion-commands.mjs';
import {guardRows} from './ai-key-guard.mjs';
import {prepareProperty} from './property-tracks.mjs';
import {offsetRows} from './ai-key-patterns.mjs';
import {rowAt,rowPath,shapeRows} from './ai-key-curves.mjs';
import {materialTrack} from './material-sampler.mjs';
import {clipHits} from './motion-events.mjs';
import {timelineOwner} from './motion-owner.mjs';
import {timelineRows,keyTime,keyCurve,defaultEase} from './timeline-rows.mjs';
import {frameRate} from './scene-model.mjs';
import {channelEffect} from './motion-channel-mix.mjs';
import {authoredKey,clockTime,trackSegment} from './value-curve.mjs';

function ownerAt(model,clip){
  if(clip!==undefined&&(typeof clip!=='string'||!clip.trim()))throw Error('clip 需要片段 ID，省略时使用主轴');
  return timelineOwner(model,clip).owner;
}

function priorKeys(owner,id,member){
  return selectedPartner(owner.mix?.channels[id],member)?.keys??owner.tracks[id];
}

export function resolveBoneTracks(model,spec){
  if(spec.bones===undefined)return spec;
  const tracks=ownerAt(model,spec.clip).propertyTracks??[];
  if(spec.props!==undefined&&(!spec.props||typeof spec.props!=='object'||Array.isArray(spec.props)))
    throw Error('keys.props 需要按通道 ID 分组');
  const props=Object.assign(Object.create(null),spec.props),boneTracks=new Map();
  for(const bone of spec.bones){
    const {target,channel,at}=bone;
    if(!model.rig.bones?.some(b=>b.id===target))throw Object.assign(Error('找不到骨骼 '+target),{at});
    const old=tracks.find(r=>r.kind==='bone'&&r.target===target&&r.channel===channel);
    const id=old?.id??target+'.'+channel;
    if(!old&&tracks.some(r=>r.id===id))throw Object.assign(Error('属性轨 ID 已占用 '+id),{at});
    if(Object.hasOwn(props,id))throw Object.assign(Error('请勿同时写入同一属性轨 '+id),{at});
    props[id]=bone.rows;
    boneTracks.set(id,bone);
  }
  return {...spec,props,boneTracks};
}

function shortKey(key){
  if(!Array.isArray(key))return [keyTime(key),key.id??key.name??key.kind];
  const [t,value]=key;
  if(Array.isArray(value)&&value.length>6)return [t,{length:value.length},...structuredClone(key.slice(2))];
  return structuredClone(key);
}

function nearbyKeys(keys,at){
  const i=at===undefined?0:keys.findIndex(k=>keyTime(k)>=at);
  const start=Math.max(0,Math.min(i<0?keys.length:i-1,keys.length-3));
  return {span:[keyTime(keys[0]),keyTime(keys.at(-1))],around:keys.slice(start,start+3)};
}

function colorKeys(keys,at){
  const {span,around}=nearbyKeys(keys,at);
  return {span,around:structuredClone(around),defaultCurve:'linear',
    ...at!==undefined&&{coefficients:materialTrack(keys)(at)}};
}

export function* materialRows(model,{clip,at,detail}){
  if(at!==undefined&&!Number.isFinite(at))throw Error('at 需要有限的参数值或秒数');
  const sources=clip===undefined?[model.rig,model.animation,...model.animation.clips??[]]:[ownerAt(model,clip)];
  for(const source of sources){
    const owner=source===model.rig?'parameter':source===model.animation?'master':'clip';
    for(const {id,target,parameter,keys} of source.materials??[]){
      yield {kind:'materials',id,target,owner,parameter,clip:owner==='clip'?source.id:undefined,keys:keys.length,
        ...(detail||at!==undefined)&&colorKeys(keys,at)};
    }
  }
}

function curveName(key,fallback){
  const curve=keyCurve(key)??fallback;
  return Array.isArray(curve)?'bezier':curve;
}

export function matchesCurve(row,terms){
  if(row.kind!=='tracks'&&row.kind!=='materials'||row.type==='events')return false;
  const keys=row.frames??row.around;
  return keys?.some(key=>terms.includes(curveName(key,row.ease??row.defaultCurve).toLowerCase()));
}

function frameNeighbors(row,at,fps){
  const {around}=nearbyKeys(row.keys,at);
  return around.map(key=>{
    const time=keyTime(key),nearest=Math.round(time*fps);
    // Imported keys can fall between frames. Never move them onto the grid.
    const n=nearest/fps===time?nearest:time*fps;
    if(row.type==='events')return [n,key.name??key.id];
    const shape=curveName(key,defaultEase(row));
    if(row.type==='material'){
      const {at,curve,...color}=structuredClone(key);
      return [n,color,shape];
    }
    const [,value]=shortKey(key);
    return [n,value,shape];
  });
}

export function* trackRows(model,{clip,at,detail,frame,fps}){
  const owner=ownerAt(model,clip);
  if(frame!==undefined||fps!==undefined){
    if(at!==undefined||!Number.isSafeInteger(frame)||frame<0||!['string','number'].includes(typeof fps))
      throw Error('按帧查键需要非负整数 frame 和 fps，不能同时用 at');
    fps=frameRate(fps);
    at=frame/fps;
    if(at>owner.duration)throw Error('frame 超过目标时间轴的 '+owner.duration+' 秒');
  }
  if(at!==undefined&&(!Number.isFinite(at)||at<0||at>owner.duration))
    throw Error('at 应在目标时间轴的 0 到 '+owner.duration+' 秒内');
  for(const row of timelineRows(owner)){
    const {keys,type,record,channel,target}=row;
    const id=record?.id??(type==='param'?target:row.id);
    const item={kind:'tracks',id,keys:keys.length,type,channel,target:target===id?undefined:target,clip};
    if(row.rule?.id&&(type==='param'||type==='partner')){
      item.member=row.rule.id;
      item.effect=channelEffect(owner.mix,owner.mix.channels[target],row.rule);
      item.fromEffect=row.rule.fromEffect;
      if(detail||at!==undefined)Object.assign(item,{gain:row.rule.gain,origin:row.rule.origin});
    }
    if((detail||at!==undefined)&&keys.length){
      if(frame!==undefined){
        item.frames=frameNeighbors(row,at,fps);
        if(row.rule?.mode)item.mode=row.rule.mode;
      }else if(type==='material')Object.assign(item,colorKeys(keys,at));
      else{
        const {span,around}=nearbyKeys(keys,at);
        Object.assign(item,{span,around:around.map(shortKey),ease:defaultEase(row),mode:row.rule?.mode});
      }
    }
    yield item;
  }
}

function nearestTime(keys,at,precision,limit){
  if(!Array.isArray(keys)||!keys.length)return;
  const [lo,hi]=trackSegment(keys,at,'linear',precision);
  const a=keys[lo][0],b=keys[hi][0];
  const wanted=clockTime(at,precision);
  if(clockTime(a,precision)===wanted)return a;
  if(clockTime(b,precision)===wanted)return b;
  if(!limit)return;
  const left=Math.abs(a-at),right=Math.abs(b-at);
  const epsilon=Number.EPSILON*Math.max(1,at,a,b);
  if(Math.min(left,right)>limit+epsilon)return;
  if(lo!==hi&&Math.abs(left-right)<=epsilon)throw Error('两侧键距离相同，请指定 '+a+' 或 '+b);
  return left<right?a:b;
}

const microsecond=1e-6;
function snapRows(rows,path,keys,precision,duration,snap,onMove,indices){
  if(!Array.isArray(rows)||!rows.length)throw Error(path+' 需要关键帧列表');
  return rows.map((row,i)=>{
    const source=rowPath(path,i,indices), [at,...values]=rowAt(row,source);
    try{
      if(at<0||at>duration)throw Error('关键帧时间超界');
      const tolerance=snap==='frame'?(at===0?0:microsecond):snap;
      const time=nearestTime(keys,at,precision,tolerance);
      if(time===undefined&&snap==='frame')return row;
      if(time===undefined)throw Error('未找到容差内已有键。用 find 查询轨道或省略 snap 插入新键');
      if(time!==at)onMove(at,time);
      return [time,...values];
    }catch(error){error.at=source;throw error;}
  });
}

export function snapKeys(model,spec){
  const {clip,snap}=spec,owner=ownerAt(model,clip);
  if(snap==='frame'&&!spec.fps)throw Error('keys.snap 为 frame 时还需指定 keys.fps');
  if(snap!=='frame'&&(!Number.isFinite(snap)||snap<0))throw Error('keys.snap 需要非负秒数，0 只允许已有时刻');
  const info={moved:0,first:[]};
  function align(tracks,kind){
    if(!tracks||typeof tracks!=='object'||Array.isArray(tracks))throw Error('keys.'+kind+' 需要按通道 ID 分组');
    const result=Object.create(null);
    for(const [id,rows] of Object.entries(tracks)){
      const property=kind==='props';
      const channel=property?owner.propertyTracks?.find(r=>r.id===id):model.rig.parameters[id];
      const keys=property?channel?.keys:priorKeys(owner,id,spec.member);
      const bone=property?spec.boneTracks?.get(id):undefined;
      const path=bone?.at??'keys.'+kind+'.'+id;
      result[id]=snapRows(rows,path,keys,channel?.timePrecision,owner.duration,snap,(from,to)=>{
        info.moved++;
        if(info.first.length<5)info.first.push({kind,id,from,to});
      },bone?.indices);
    }
    return result;
  }
  const {params,props={}}=spec;
  return {...spec,params:align(params,'params'),props:align(props,'props'),snapped:info};
}

// The source order may differ from the sorted authored track. Keep the original
// row for diagnostics, but only save the finished track in the document history.
function mergeRows(model,owner,id,channel,rows,property,path,sourceIndices){
  const at=t=>clockTime(t,channel.timePrecision);
  const prior=property?channel.keys:owner.tracks[id]??[];
  const keys=new Map(prior.map(k=>[at(k[0]),k])),indices=new Map();
  const check=property?null:keyLimits(channel,id,owner.duration,owner.mix);
  for(const [i,row] of rows.entries()){
    const source=rowPath(path,i,sourceIndices);
    const [time,value,curve]=rowAt(row,source);
    const t=at(time);
    try{check?.(row);}catch(error){error.at=source;throw error;}
    indices.set(t,i);
    keys.set(t,updatedKey(time,value,curve,keys.get(t)));
  }
  const result=structuredClone([...keys.values()].sort((a,b)=>a[0]-b[0]));
  if(property){
    try{prepareProperty(model,{...channel,keys:result},owner.duration);}
    catch(error){
      const i=indices.get(at(result[error.keyIndex]?.[0]));
      error.at=i===undefined?path:rowPath(path,i,sourceIndices);
      throw error;
    }
  }
  return result;
}

// A prior file can have rounded seconds. Never grow a near-duplicate by silently
// putting a frame-exact key next to one from a microsecond timeline.
function checkClock(prior,values,channel,spec,curve,source,indices){
  const checkFrames=spec.fps&&!spec.snapped&&prior?.length;
  const clock=t=>clockTime(t,channel?.timePrecision);
  const range=new Set();
  for(const [i,row] of values.entries()){
    const at=rowPath(source,i,indices),[time]=rowAt(row,at);
    if(range.has(clock(time)))throw Object.assign(Error(source+' 同一时刻不能写入两次'),{at});
    range.add(clock(time));
    if(!checkFrames||time===0)continue;
    let near;
    try{near=nearestTime(prior,time,channel.timePrecision,microsecond);}
    catch(error){error.at=at;throw error;}
    if(near!==undefined&&clock(near)!==clock(time))
      throw Object.assign(Error('帧号紧邻已有键 '+near+' 秒，改已有键请加 snap:0.000001，混合增改用 snap:"frame"，新增亚帧请用秒'),{at});
  }
  if(curve==='pchip'&&prior?.length){
    const first=clock(values[0][0]),last=clock(values.at(-1)[0]);
    const extra=prior.find(([t])=>first<clock(t)&&clock(t)<last&&!range.has(clock(t)));
    if(extra)throw Object.assign(Error('pchip 跨过未选的旧键 '+extra[0]+' 秒，请补上该键或缩小范围'),{at:source});
  }
}

function addKeys(model,owner,spec,tracks,property,emit){
  const {clip}=spec;
  const path=property?'keys.props':'keys.params';
  if(!tracks||typeof tracks!=='object'||Array.isArray(tracks))throw Error(path+' 需要按通道 ID 分组');
  const entries=Object.entries(tracks);
  const group=clip&&!property&&!spec.member&&!spec.guard&&entries.some(([,rows])=>rows?.length>1)?structuredClone(owner.tracks):null;
  let count=0;
  for(const [id,values] of entries){
    const bone=property?spec.boneTracks?.get(id):undefined,source=bone?.at??path+'.'+id;
    const curve=property?bone?.curve:spec.curve;
    const channel=property?owner.propertyTracks?.find(r=>r.id===id):Object.hasOwn(model.rig.parameters,id)&&model.rig.parameters[id];
    if(bone&&channel&&(channel.kind!=='bone'||channel.target!==bone.target||channel.channel!==bone.channel))
      throw Object.assign(Error('同批编辑改变了目标骨骼轨 '+id),{at:source});
    if(!channel&&!bone)throw Error(source+' 找不到'+(property?'已有属性轨道':'参数'));
    if(!Array.isArray(values)||!values.length)throw Error(source+' 需要若干 [秒,值,可选曲线]');
    const prior=property?channel?.keys:priorKeys(owner,id,spec.member);
    checkClock(prior,values,channel,spec,curve,source,bone?.indices);
    const shaped=shapeRows(values,curve,source,bone?.indices);
    const authored=bone?.relative?offsetRows(shaped,bone,model.rig.bones.find(b=>b.id===bone.target)):shaped;
    count+=authored.length;
    const anchors=guardRows(spec,prior,channel,authored,{property,owner,id,path:source});
    const rows=anchors.length?[...authored,...anchors]:authored;
    if(!property&&(spec.member||spec.guard)){
      for(const [i,row] of rows.entries()){
        const at=i<authored.length?rowPath(source,i):'keys.guard';
        const [time,value,curve]=rowAt(row,at);
        emit({op:'motion-key',clip,name:id,member:spec.member,time,value,curve},at);
      }
      continue;
    }
    if(!channel){
      const value={kind:'bone',target:bone.target,channel:bone.channel};
      value.keys=mergeRows(model,owner,id,{...value,id,keys:[]},rows,true,source,bone.indices);
      emit({op:'property-set',id,clip,value},source);
      continue;
    }
    if(!group&&rows.length===1){
      const first=rowPath(source,0,bone?.indices);
      const [time,value,curve]=rowAt(rows[0],first);
      const command=property?{op:'property-key',id}:{op:'motion-key',name:id};
      const inherited=curve??(property?authoredKey(channel.keys,time,channel.timePrecision)?.[2]:undefined);
      emit({...command,clip,time,value,curve:inherited},first);
      continue;
    }
    const keys=mergeRows(model,owner,id,channel,rows,property,source,bone?.indices);
    if(group)group[id]=keys;
    else emit(property?{op:'property-set',id,clip,value:{keys}}:{op:'track',name:id,keys},source);
  }
  if(group)emit({op:'motion-clip',id:clip,tracks:group},path);
  return count;
}

export function changedKeyTimes(model,spec){
  const {params={},props={},clip}=spec;
  const times=new Set(spec.guard);
  for(const rows of [...Object.values(params),...Object.values(props)])for(const [t] of rows)times.add(t);
  if(!clip)return [...times];
  const {animation:a}=model,owner=ownerAt(model,clip),placed=new Set();
  for(const layer of a.layers??[])if(layer.clip===clip){
    const source={...layer,eventMinWeight:0};
    for(const time of times)clipHits(source,{time},owner,0,a.duration,t=>{placed.add(t);return false;});
  }
  return [...placed];
}

export function planKeys(model,spec,emit){
  const {clip,params,props={}}=spec,owner=ownerAt(model,clip);
  const count=addKeys(model,owner,spec,params,false,emit)+addKeys(model,owner,spec,props,true,emit);
  if(!count)throw Error('keys 需要 params、bones 或已有的 props 轨道');
  const layers=clip?(model.animation.layers??[]).filter(l=>l.clip===clip).map(l=>l.id):undefined;
  return {clip,count,...spec.guard&&{guard:spec.guard},...spec.member&&{member:spec.member},
    snapped:spec.snapped,layers:layers?.slice(0,5),layerCount:layers?.length};
}
