import {autoRoutes,faceNames,faceMapping,faceRoutes,routeValue} from './face-response.mjs';
import {boneChannels} from './skeleton-transform.mjs';

export function fields(value,keys,path){
  if(!value||Array.isArray(value)||typeof value!=='object')throw Error(path+' 需要对象');
  const extra=Object.keys(value).find(k=>!keys.includes(k));
  if(extra!==undefined)throw Error(path+'.'+extra+' 未识别，可用 '+keys.slice(0,12).join(' ')+(keys.length>12?' 等。用 find 查询':''));
  return value;
}

export function poseValues(model,{face={},values={}},map){
  const parameters=model.rig.parameters,out={};
  fields(values,Object.keys(parameters),'values');
  for(const [id,value] of Object.entries(values)){
    const p=parameters[id];
    if(!Number.isFinite(value)||value<p.min||value>p.max)throw Error(id+' 范围为 '+p.min+' 到 '+p.max);
    out[id]=value;
  }
  fields(face,Object.keys(faceNames),'face');
  if(map!==undefined){
    fields(map,Object.keys(faceNames),'map');
    if(Object.values(map).some(id=>typeof id!=='string'||!id))throw Error('map 需要有效的参数 ID');
  }
  if(!Object.keys(face).length&&!map)return out;
  const mapping=faceMapping(parameters,map);
  const routes=faceRoutes(parameters,mapping,autoRoutes(parameters,mapping));
  if(!routes.has('blink')&&routes.has('blinkL')&&routes.has('blinkR'))
    routes.set('blink',[...routes.get('blinkL'),...routes.get('blinkR')]);
  for(const [source,value] of Object.entries(face)){
    if(!routes.has(source))throw Error('未匹配 face.'+source+'，可用 '+[...routes.keys()].join(' '));
    for(const route of routes.get(source)){
      const {target,input:[lo,hi]}=route;
      if(Object.hasOwn(out,target))throw Error('同一次动作重复指定 '+target);
      if(!Number.isFinite(value)||value<lo||value>hi)throw Error('face.'+source+' 范围为 '+lo+' 到 '+hi);
      out[target]=routeValue(route,value);
    }
  }
  return out;
}

function editableCue({layers=[],clips=[]},id){
  const layer=layers.find(l=>l.id===id),clip=clips.find(c=>c.id===id);
  if(!layer||layer.clip!==id||!clip||layers.filter(l=>l.clip===id).length!==1)
    throw Error('只能调整同名片段与其独占的动作层 '+id);
  const one=keys=>keys.length===1&&keys[0].length===2&&keys[0][0]===0;
  if(clip.events?.length||clip.baked||clip.performance||clip.mix||!Object.values(clip.tracks).every(one)||
     clip.propertyTracks?.some(r=>r.kind!=='bone'||!one(r.keys))||layer.rate!==1||layer.offset||
     layer.mode!=='override'||layer.loop||layer.fadeCurve!=='sine')
    throw Error('片段含额外动画，请用原生命令保留关键帧和混合设置');
  const at=layer.start+layer.fadeIn;
  return {at,in:layer.fadeIn,hold:Math.max(0,layer.end-at-layer.fadeOut),out:layer.fadeOut,
    enabled:layer.enabled,weight:layer.weight,tracks:clip.tracks,boneTracks:clip.propertyTracks??[]};
}

const blink={attack:.08,release:.12},gesture={attack:.25,release:.3};
function envelope(cue,duration){
  const {at,hold=0}=cue,defaults=Object.keys(cue.face??{}).some(k=>k.startsWith('blink'))?blink:gesture;
  if(!Number.isFinite(at)||at<0||at>duration)throw Error('at 须在主轴 0 到 '+duration+' 秒内');
  const attack=cue.in??Math.min(defaults.attack,at),release=cue.out??Math.min(defaults.release,duration-at-hold);
  if(![attack,release,hold].every(v=>Number.isFinite(v)&&v>=0)||attack>at||at+hold+release>duration+1e-9)
    throw Error('进入、保持、退出需非负且不得超出主轴');
  const start=at-attack,end=Math.min(duration,at+hold+release);
  if(start===end||at===end&&end<duration)throw Error('目标时刻需有保持或退出时长');
  const span=end-start,fadeIn=Math.min(attack,span);
  let fadeOut=Math.min(release,span-fadeIn);
  if(fadeIn+fadeOut>span)fadeOut=Math.max(0,fadeOut-Number.EPSILON*span);
  return {start,end,fadeIn,fadeOut,enabled:cue.enabled??true,weight:cue.weight??1,fadeCurve:'sine'};
}

function boneTargets(model,bones={}){
  const rows=[];
  fields(bones,(model.rig.bones??[]).map(b=>b.id),'bones');
  for(const [target,channels] of Object.entries(bones)){
    fields(channels,boneChannels,'bones.'+target);
    for(const [channel,value] of Object.entries(channels)){
      if(!Number.isFinite(value))throw Error('骨属性需要数值 '+target+'.'+channel);
      rows.push({id:target+'.'+channel,kind:'bone',target,channel,keys:[[0,value]]});
    }
  }
  return rows;
}

export function cueCommands(model,cues,map,emit){
  const {clips=[],layers=[],duration}=model.animation;
  const ids=new Set([...clips,...layers].map(r=>r.id));
  let next=1;
  const changed=[];
  for(const [i,cue] of cues.entries()){
    const where='cues['+i+']';
    try{
      fields(cue,['at','id','edit','face','values','bones','in','hold','out','weight','enabled','drivePendulums'],where);
      for(const field of ['at','in','out','hold','weight'])if(Object.hasOwn(cue,field)&&!Number.isFinite(cue[field]))
        throw Error(field+' 需要数值');
      if(cue.enabled!==undefined&&typeof cue.enabled!=='boolean')throw Error('enabled 需要布尔值');
      if(cue.weight!==undefined&&(cue.weight<0||cue.weight>1))throw Error('weight 需要 0 至 1');
      const editing=Object.hasOwn(cue,'edit');
      if(editing&&Object.hasOwn(cue,'id'))throw Error('编辑用 edit，新增用 id');
      while(ids.has('cue-'+next))next++;
      const id=editing?cue.edit:cue.id===undefined?'cue-'+next:cue.id;
      if(typeof id!=='string'||!id.trim()||!editing&&ids.has(id)||changed.some(c=>c.id===id))
        throw Error('动作名为空或已存在 '+id);
      ids.add(id);
      const old=editing?editableCue(model.animation,id):{};
      const spec={...old,...cue},timing=envelope(spec,duration),targets=poseValues(model,cue,map);
      const bones=new Map((old.boneTracks??[]).map(r=>[r.id,r]));
      for(const row of boneTargets(model,cue.bones))bones.set(row.id,row);
      const propertyTracks=[...bones.values()];
      const tracks={...old.tracks,...Object.fromEntries(Object.entries(targets).map(([k,v])=>[k,[[0,v]]]))};
      if(!Object.keys(tracks).length&&!propertyTracks.length)throw Error('请指定 face、values 或 bones');
      emit({op:'motion-clip',id,duration:timing.end-timing.start,tracks,propertyTracks},where);
      if(cue.drivePendulums!==undefined)timing.drivePendulums=cue.drivePendulums;
      emit({op:'motion-layer',id,clip:id,...timing},where);
      changed.push({id,at:spec.at,span:[timing.start,timing.end],targets,bones:propertyTracks.length,
        ...editing&&{enabled:timing.enabled,weight:timing.weight}});
    }catch(error){error.at=where;throw error;}
  }
  return changed;
}
