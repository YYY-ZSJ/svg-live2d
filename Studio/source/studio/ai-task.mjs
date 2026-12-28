import {changedKeyTimes} from './ai-keys.mjs';
import {reviewRegion} from './ai-objects.mjs';
import {checkSculpt} from './ai-sculpt.mjs';
import {checkWeights} from './ai-weights.mjs';
import {checkReimport} from './ai-reimport.mjs';
import {planEdits} from './ai-edit.mjs';
import {checkLashControls} from './face-lash.mjs';
import {checkSamples} from './ai-query.mjs';

const framesLimit=8;
export function reviewFrames(model,request,cues,deform,bake,contact){
  const {times}=request;
  const duration=model.animation.duration;
  if(times!==undefined){
    if(!Array.isArray(times)||!times.length||times.length>framesLimit||times.some(t=>!Number.isFinite(t)||t<0||t>duration))
      throw Error('times 需要 1 到 '+framesLimit+' 个主轴内的秒数');
    return times;
  }
  const pose=request.keys?.firstPose||request.face||request.values||request.ops?.some(op=>op.op==='pose');
  const keys=request.keys?changedKeyTimes(model,request.keys):[];
  if(deform)keys.push(...deform.span,deform.at);
  const window=bake?.refresh;
  const focus=window?[...window.range,window.beforeWorst?.time,bake.worst?.time].filter(Number.isFinite):[];
  if(bake?.marks&&!window){
    focus.push(bake.from,bake.refinement?.initialWorst?.time??(bake.from+bake.to)/2,bake.to);
    if(bake.worst)focus.push(bake.worst.time);
  }
  if(contact){
    keys.push(...contact.range,...contact.affected);
    focus.push(contact.before.time,contact.after.time);
  }
  keys.push(...focus);
  if(!cues.length&&!keys.length)return pose||!duration?[null]:[0,duration*.25,duration*.5,duration*.75];
  const peaks=[...new Set([...cues.map(c=>c.at),...keys])].sort((a,b)=>a-b);
  const start=Math.min(peaks[0],...cues.map(c=>c.span[0])),end=Math.max(peaks.at(-1),...cues.map(c=>c.span[1]));
  const border=pose?[null,start]:[start];
  const all=[...new Set([...border,...peaks,end])];
  if(all.length<=framesLimit)return all;
  const keep=new Set(focus);
  const timeline=all.filter(t=>t!=null&&!keep.has(t)),room=framesLimit-(pose?1:0)-keep.size;
  if(room===1)keep.add(timeline[Math.floor(timeline.length/2)]);
  else for(let i=0;i<room;i++)keep.add(timeline[Math.round(i*(timeline.length-1)/(room-1))]);
  return all.filter(t=>t==null||keep.has(t));
}

function briefValues(values){
  if(!values||Object.keys(values).length<=6)return values;
  return {total:Object.keys(values).length,first:Object.fromEntries(Object.entries(values).slice(0,6))};
}

export function prepareEdit(session,request,sampleDrawing){
  const {command,preview,sources,checkRig,checkTransfer,checkContact,cues,keySpec}=planEdits(session,request,sampleDrawing);
  const {base,rig,pose}=preview;
  try{
    const draft=session.preview(command);
    if(request.head?.eyes)checkLashControls(draft.model.rig,request.head.eyes);
    if(preview.reimport)checkReimport(draft.model,preview.reimport,request.reimport);
    if(checkContact)preview.contact.after=checkContact(draft.model);
    if(preview.weights&&(preview.dynamics||preview.contact))preview.weights.final=checkWeights(draft.model,request.weights,preview.weights);
    if(preview.sculpt)preview.sculpt.check=checkSculpt(draft.model,preview.sculpt,request.sculpt.check);
    if(checkTransfer)preview.transfer.check=checkTransfer(draft.model);
    if(checkRig)Object.assign(rig,checkRig(draft.model));
    const verified=checkSamples(draft.model,request.expect);
    const times=reviewFrames(draft.model,{...request,keys:keySpec},cues,preview.weights?.deform,preview.dynamics?.bake,preview.contact);
    const region=reviewRegion(draft.model,request);
    const result={ok:true,mode:'preview',...preview,revision:draft.revision,changed:base!==draft.revision,
      pose:briefValues(pose),verified,
      cues:preview.cues?.map(c=>({...c,targets:briefValues(c.targets),span:c.span.map(s=>+s.toFixed(6))}))};
    return {draft,command,sources,cues,times,region,result};
  }catch(error){
    if(sources[error.commandIndex])error.at=sources[error.commandIndex];
    throw error;
  }
}
