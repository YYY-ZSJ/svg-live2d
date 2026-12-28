import {fields} from './ai-cues.mjs';
import {planKeys} from './ai-keys.mjs';
import {meshSkin,trialModel,weightTimes} from './ai-weights-plan.mjs';
import {inspectMotion,motionSummary} from './ai-weights-motion.mjs';
import {timelineOwner} from './motion-owner.mjs';
import {authoredKey,clockTime} from './value-curve.mjs';
import {anchoredVertices} from './skin-fold-guard.mjs';
import {vertexWeights} from './skin-weights.mjs';

const vertexLimit=16,pageLimit=12,editLimit=128;
function channel(model,{id,clip,bone}){
  const links=model.rig.meshLinks?.filter(l=>l.id===id||l.target===id)??[];
  const [link]=links;
  if(link&&(links.length>1||model.rig.skins.some(s=>s.id===id||s.target===id)))
    throw Error('请指定唯一的网格或独立修形附件 ID');
  if(link&&!link.ownDeform)throw Error(id+' 继承主件 '+link.source+' 的修形，没有独立键');
  const skin=meshSkin(model,link?.source??id),target=link?.id??skin.id;
  if(clip!==undefined&&(typeof clip!=='string'||!clip.trim()))throw Error('请给片段 ID，省略 clip 选择主轴');
  const {owner}=timelineOwner(model,clip);
  const track=owner.propertyTracks?.find(t=>t.kind==='deform'&&t.target===target);
  if(!track)throw Error((clip??'主轴')+' 中找不到 '+id+' 的修形轨，请用 find 查询 tracks');
  if(bone!==undefined&&!model.rig.bones?.some(b=>b.id===bone))throw Error('找不到目标骨 '+bone);
  const derived=new Set(skin.mesh.refinements?.map(r=>r.vertex)),pins=anchoredVertices(skin,model.rig.sharedEdges);
  function validate(i){
    if(!Number.isInteger(i)||i<0||i>=skin.mesh.vertices.length)throw Error('顶点需要 0 至 '+(skin.mesh.vertices.length-1)+' 的序号');
    if(derived.has(i))throw Error('顶点 '+i+' 是保形从属点，请改上游控制点');
    if(bone!==undefined&&!(vertexWeights(skin,i)?.[bone]>0))throw Error('顶点 '+i+' 不受 '+bone+' 影响');
  }
  const info={id:target,source:link?.source,track:track.id,clip,bone,space:'material',clock:clip?'clip':'main',precision:track.timePrecision};
  return {owner,track,validate,pins,info};
}

// The bone-specific value is the total in material coordinates, not the
// residual. It survives recomputing the weighted center on a later import.
function offset([x,y,extra],bone){
  const [dx,dy]=bone===undefined?[0,0]:extra?.[bone]??[0,0];
  return [x+dx,y+dy];
}

export function queryOffsets(model,spec){
  const {owner,track,validate,pins,info}=channel(model,fields(spec,
    ['id','clip','bone','vertices','from','to','cursor','limit'],'weights'));
  const {vertices,from=0,to=owner.duration,cursor=0,limit=5}=spec;
  if(!Array.isArray(vertices)||!vertices.length||vertices.length>vertexLimit||new Set(vertices).size!==vertices.length)
    throw Error('vertices 需要 1 至 '+vertexLimit+' 个不同的顶点序号');
  vertices.forEach(validate);
  const clock=t=>clockTime(t,track.timePrecision);
  if(![from,to].every(Number.isFinite)||from<0||to<from||clock(to)>clock(owner.duration))
    throw Error('from、to 需要在对应时间轴 0 至 '+owner.duration+' 秒内递增或相同');
  if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isInteger(limit)||limit<1||limit>pageLimit)
    throw Error('cursor 为非负整数，limit 为 1 至 '+pageLimit+' 的整数');
  let count=0;
  const keys=[];
  for(const [time,value,curve] of track.keys){
    if(clock(time)<clock(from))continue;
    if(clock(time)>clock(to))break;
    if(count++<cursor||keys.length>=limit)continue;
    keys.push([time,structuredClone(curve??'linear'),vertices.map(i=>offset(value[i],info.bone))]);
  }
  const next=cursor+keys.length;
  return {revision:model.revision,...info,vertices,pinned:vertices.filter(i=>pins.has(i)),total:count,keys,...next<count&&{next}};
}

function patchRows({track,validate,pins,info},{set,keepPins=true}){
  if(typeof keepPins!=='boolean'||!Array.isArray(set)||!set.length||set.length>editLimit)
    throw Error('weights.offsets.set 需要 1 至 '+editLimit+' 行，keepPins 为布尔值');
  const grouped=new Map(),first=[],used=new Set();
  let changed=0;
  for(const [n,row] of set.entries()){
    try{
      if(!Array.isArray(row)||row.length!==4||!row.every(Number.isFinite))throw Error('需要 [秒,顶点,dx,dy]');
      const [at,i,x,y]=row;
      validate(i);
      if(keepPins&&pins.has(i))throw Error('顶点 '+i+' 是保护点，请检查接缝和固定点');
      const key=authoredKey(track.keys,at,track.timePrecision);
      if(at<0||!key)throw Error((info.clip??'主轴')+' 在 '+at+' 秒没有修形键，请用 weights 的 vertices 查询实际时刻');
      const time=key[0],tag=time+'/'+i;
      if(used.has(tag))throw Error('同一键的顶点 '+i+' 不能重复写入');
      used.add(tag);
      const [a,b]=offset(key[1][i],info.bone);
      if(x===a&&y===b)continue;
      changed++;
      if(!grouped.has(time))grouped.set(time,structuredClone(key));
      const p=grouped.get(time)[1][i];
      if(info.bone===undefined){p[0]=x;p[1]=y;}
      else (p[2]??={})[info.bone]=[x-p[0],y-p[1]];
      if(first.length<3)first.push([time,i,[a,b],[x,y]]);
    }catch(error){error.at='weights.offsets.set['+n+']';throw error;}
  }
  if(!grouped.size)throw Error('偏移与已有键相同，没有改动');
  return {rows:[...grouped.values()],first,changed};
}

export function checkOffsets(model,{offsets:{clip},from,to,fps},report){
  // Check the authored clip even if nothing schedules it on the master.
  const local=clip?{...model,animation:timelineOwner(model,clip).owner,rig:{...model.rig,sliders:[]}}:model;
  const [start,end]=report.range;
  const clock=t=>clockTime(t,report.precision);
  // Keep both the decimal key and the actual playback clock in the review.
  if(Number.isFinite(from)&&clock(from)===clock(start))from=Math.min(from,start,clock(start));
  if(Number.isFinite(to)&&clock(to)===clock(end))to=Math.min(local.animation.duration,Math.max(to,end,clock(end)));
  if(from>start||to<end)throw Error('weights.from、to 必须包含所有修改的键');
  const times=weightTimes(local,{from,to,fps},'weights',{hold:[from??0,start,end]});
  const result=inspectMotion(local,new Set([report.source??report.id]),times);
  if(result.unresolved){
    const {id,time,face}=result.worst;
    throw Object.assign(Error((clip??'主轴')+' 在 '+time+' 秒的 '+id+' 面 '+face+' 折叠或面积不足，请减小偏移'),{at:'weights.offsets.set'});
  }
  return {samples:times.length,window:[times[0],times.at(-1)],...motionSummary(result)};
}

export function planOffsets(model,spec,emit){
  const {offsets}=fields(spec,['offsets','from','to','fps'],'weights');
  const source=channel(model,fields(offsets,['id','clip','bone','set','keepPins'],'weights.offsets'));
  const {rows,first,changed}=patchRows(source,offsets),{info}=source,{clip}=info;
  const commands=[],times=rows.map(r=>r[0]);
  const keys=planKeys(model,{clip,params:{},props:{[info.track]:rows}},c=>commands.push(c));
  const report={...info,keys:keys.count,changed,range:[Math.min(...times),Math.max(...times)],first};
  if(clip){
    report.layers=keys.layerCount;
    report.sliders=model.rig.sliders?.filter(s=>s.clip===clip).length??0;
  }
  const final=checkOffsets(trialModel(model,commands),spec,report);
  for(const c of commands)emit(c,'weights.offsets');
  return {offsets:report,samples:final.samples,final};
}
