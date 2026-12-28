import {fields} from './ai-cues.mjs';
import {at,invert} from './geometry.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {clockTime} from './value-curve.mjs';
import {motionParents} from './contact-pin.mjs';
import {weightTimes} from './ai-weights-plan.mjs';

export function contactError(path,message,hint){
  const error=Error(message);
  error.at='contact.'+path;
  if(hint)error.hint=hint;
  return error;
}

function pointAttachment(model,id,field){
  const item=model.rig.attachments?.find(a=>a.id===id);
  if(item?.kind!=='point')throw contactError(field,'找不到点附件 '+id,'用 find 查询 kind 为 attachments 的挂点');
  return item;
}

const pair=value=>Array.isArray(value)&&value.length===2&&value.every(Number.isFinite);

function pickLocal(model,bone,pick,time){
  if(!pair(pick))throw contactError('pick','需要 from 时刻的画布坐标 [x,y]');
  const [{skeleton}]=evaluateFrames(model,[{time}],{bones:[bone]});
  if(!skeleton.activeBones.has(bone))throw contactError('bone',bone+' 在 '+time+' 秒未启用');
  try{return at(invert(skeleton.world.get(bone)),pick);}
  catch{throw contactError('pick','无法反算 '+bone+' 的局部坐标','请检查首帧零尺度，或直接提供 point');}
}

function origin(model,spec,from){
  if(spec.attachment!==undefined){
    if(spec.bone!==undefined||spec.point!==undefined||spec.pick!==undefined)throw contactError('attachment','挂点已提供骨和局部位置');
    const {bone,point,when}=pointAttachment(model,spec.attachment,'attachment');
    if(!bone)throw contactError('attachment','接触点需要绑定在可移动的骨上');
    return {bone,point,sourceWhen:when};
  }
  const source=model.rig.bones?.find(b=>b.id===spec.bone);
  if(!source)throw contactError('bone','请指定接触骨或点附件','用 find 查询 bones 或 attachments');
  if(spec.pick!==undefined){
    if(spec.point!==undefined)throw contactError('pick','请在画布 pick 和骨内 point 中选一种');
    return {bone:source.id,point:pickLocal(model,source.id,spec.pick,from)};
  }
  const point=spec.point===undefined?[source.length,0]:spec.point;
  if(!pair(point))throw contactError('point','需要骨局部坐标 [x,y]');
  return {bone:source.id,point};
}

function anchor(model,{target,reference,drawing,space}){
  if(drawing!==undefined){
    if(typeof drawing!=='string'||!drawing.trim())throw contactError('drawing','请指定目标绘片 ID');
    if(reference!==undefined)throw contactError('reference','跟随绘片时请移除参考骨');
    if(!pair(target))throw contactError('target','请指定绘片中的目标点 [x,y]');
    if(space!==undefined&&!['local','svg'].includes(space))throw contactError('space','绘片坐标请用 local 或 svg');
    return {drawing:{target:drawing,point:target,space:space??'local'}};
  }
  if(space!==undefined)throw contactError('space','请先指定 drawing 绘片');
  if(typeof target==='string'){
    if(reference!==undefined)throw contactError('reference','目标挂点已提供参考坐标系','删除 reference 或改用骨内 target 坐标');
    const a=pointAttachment(model,target,'target');
    return {reference:a.bone??undefined,target:a.point,targetWhen:a.when};
  }
  if(target!==undefined&&!pair(target))throw contactError('target','需要目标挂点名或坐标 [x,y]');
  if(reference!==undefined&&!model.rig.bones?.some(b=>b.id===reference))
    throw contactError('reference','参考骨不存在 '+reference,'若要跟随挂点，改用 target 指定挂点名');
  return {reference,target};
}

function validateMove(model,spec,editing){
  const {bone,move,reference}=spec;
  if(!editing&&move===undefined)return;
  const bones=model.rig.bones,parents=motionParents(bones,bone);
  const follows=reference?motionParents(bones,reference):[];
  const candidates=parents.filter(id=>!follows.includes(id)).slice(0,5);
  if(!parents.includes(move)||follows.includes(move)){
    const hint=candidates.length?'可选 move '+candidates.join(' '):'请改用独立的 target 或 reference';
    throw contactError(candidates.length?'move':spec.referenceField,!parents.includes(move)?
      move+' 不是 '+bone+' 或其父骨':'移动 '+move+' 会带动参考骨 '+reference,hint);
  }
}

// A pin made by pinInterval has one direct, uninterrupted hold plateau.
// A layered or fragmented mix needs an explicit interval.
function savedPin(model,input){
  const {pin,from,to,fps}=fields(input,['pin','from','to','fps'],'contact');
  const c=model.rig.constraints?.find(c=>c.type==='pin'&&c.id===pin);
  if(!c)throw contactError('pin','找不到接触约束 '+pin,'请用 find 查询 constraints');
  const options={bone:c.from,point:c.point,move:c.bone,axis:c.axis,target:c.target,reference:c.targetBone,fps};
  if(from!==undefined&&to!==undefined)return {...options,from,to};
  const track=r=>r.kind==='constraint'&&r.target===pin&&r.channel==='mix';
  const a=model.animation,clipIds=new Set(a.clips?.filter(c=>c.propertyTracks?.some(track)).map(c=>c.id));
  const layered=a.layers?.some(l=>l.enabled&&l.weight&&clipIds.has(l.clip));
  if(!layered&&from===undefined&&to===undefined){
    const row=a.propertyTracks?.find(track);
    if(!row&&(c.mix??1)===1)return options;
    if(row){
      const {keys,timePrecision}=row;
      const start=keys.findIndex(k=>k[1]===1),end=keys.findLastIndex(k=>k[1]===1);
      if(start>=0&&end>start&&keys.slice(start,end+1).every(k=>k[1]===1))
        return {...options,from:clockTime(keys[start][0],timePrecision),to:clockTime(keys[end][0],timePrecision)};
    }
  }
  throw contactError('from',pin+' 需要单段完全接触的范围','请同时指定 from 和 to 秒数');
}

export function contactSpec(model,input,editing){
  const pin=editing?undefined:input?.pin;
  if(pin!==undefined)input=savedPin(model,input);
  fields(input,['bone','point','pick','attachment','move','target','reference','axis','from','to','fps','fadeFrames','maxError','drawing','space'],'contact');
  const {from=0,to=model.animation.duration,fps=30,fadeFrames=0,axis='xy',maxError=1e-6}=input;
  if(![from,to,fps].every(Number.isFinite)||from<0||to<=from||to>model.animation.duration||fps<=0||fps>240)
    throw contactError('from','需要主轴内的 from 和 to 秒数，以及不大于 240 的正帧率');
  if(!Number.isSafeInteger(fadeFrames)||fadeFrames<0)throw contactError('fadeFrames','过渡帧数需要非负整数');
  if(!['x','y','xy'].includes(axis))throw contactError('axis','接触方向只能为世界轴 x、y 或 xy');
  if(!Number.isFinite(maxError)||maxError<0)throw contactError('maxError','容差需要非负数，单位与画布相同');
  const source=origin(model,input,from);
  const move=input.move===undefined&&editing?source.bone:input.move;
  const destination=anchor(model,input);
  const slots=new Set([source.sourceWhen?.slot,destination.targetWhen?.slot].filter(Boolean));
  const referenceField=input.reference!==undefined?'reference':'target';
  const options={...source,...destination,slots,move,from,to,fps,fadeFrames,axis,maxError,referenceField,pin};
  validateMove(model,options,editing);
  return options;
}

export function contactTicks(model,{from,to,fadeFrames,fps,slots,drawing}){
  const fade=fadeFrames/fps,start=Math.max(0,from-fade),end=Math.min(model.animation.duration,to+fade);
  return weightTimes(model,{from:start,to:end,fps},'contact',{hold:[from,to],slots,includeDeform:!!drawing});
}
