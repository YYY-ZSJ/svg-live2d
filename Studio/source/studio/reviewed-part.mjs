import {sourceFingerprint} from './source-identity.mjs';
import {layoutGeometry,unionBounds} from './vector-layout-geometry.mjs';
import {currentJointReviews} from './limb-joint-review.mjs';

export function reviewRecord(model,cmd,previousNote=''){
  if(cmd.reviewer!==undefined && cmd.reviewer!=='agent')throw Error('未知复核来源，智能体使用 reviewer="agent"');
  const agent=cmd.reviewer==='agent';
  if(agent&&(typeof cmd.note!=='string'||!cmd.note.trim()))throw Error('请在 note 中记录智能体判断依据');
  return {source:agent?'agent-review':'local-review',note:String(cmd.note??previousNote),
    revision:model.revision,sourceFingerprint:sourceFingerprint(model)};
}

export function reviewedRoot(model,name,fingerprint){
  const mark=currentJointReviews(model,fingerprint).find(row=>row.name===name);
  if(!mark)throw Error('原画上缺少当前关节的确认记录 '+name+'，请先在肢体面板确认位置');
  return mark;
}

export function reviewedPart(model,index,cmd) {
  const targets=cmd.targets;
  if(!Array.isArray(targets)||!targets.length||new Set(targets).size!==targets.length||targets.some(id=>!index.has(id)))throw Error('请选取当前原稿中的不同对象');
  if(typeof cmd.id!=='string'||!cmd.id.trim())throw Error('局部部件需要名称');
  const id='review/'+cmd.id,previous=model.structure?.parts.find(p=>p.id===id);
  if(previous&&previous.origin!=='local-selection')throw Error('部件 ID 已有其他来源 '+id);
  const selected=new Set(targets);
  function check(node,inside){
    if(!Array.isArray(node))return;
    const belongs=selected.has(node[1].id);
    if(belongs&&inside)throw Error('选区包含同一对象的祖先和后代');
    for(const child of node.slice(2))check(child,inside||belongs);
  }
  check(model.source.svg,false);
  const layout=layoutGeometry(model,index,{ids:targets});
  if(targets.some(t=>!layout.entries.has(t)))throw Error('局部部件请选择原图中的可绘制对象或分组');
  const bounds=targets.map(t=>layout.entries.get(t).bounds);
  const envelope=bounds.every(Boolean)?unionBounds(bounds):null;
  const review=reviewRecord(model,cmd);
  const selection=review.source==='agent-review'?'agent-selected-source-objects':'user-selected-source-objects';
  const part={id,origin:'local-selection',kind:cmd.kind,owner:cmd.owner??null,targets:[...targets],visible:{source:'svg',targets:[...targets]},
    completion:{targets:[],basis:'unknown'},status:'confirmed',confidence:0,evidence:[selection],confirmation:review,inference:null};
  if(envelope)part.bounds=envelope;
  if(cmd.axis){
    const {tip,rootJoint}=cmd.axis;
    const joint=rootJoint===undefined?null:reviewedRoot(model,rootJoint,review.sourceFingerprint);
    const root=joint?.xy??cmd.axis.root;
    if(joint&&cmd.axis.root!==undefined&&(!Array.isArray(cmd.axis.root)||cmd.axis.root.length!==2||!root.every((v,i)=>v===cmd.axis.root[i])))throw Error('显式根点与所选关节的原画坐标不一致');
    if(![root,tip].every(v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite))||Math.hypot(root[0]-tip[0],root[1]-tip[1])<=0)throw Error('局部转轴的根和端应为两个不同的原图坐标');
    part.axis={root:[...root],tip:[...tip],basis:review.source,...(joint?{rootJoint,rootJointRevision:joint.revision}:{})};
  }
  return part;
}

// Keep explicitly authored parts and the owner chain they refer to across a new prediction.
export function preserveReviewedParts(previous,next) {
  const old=new Map((previous?.parts??[]).map(p=>[p.id,p]));
  const locations=new Map(next.parts.map((p,i)=>[p.id,i]));
  function include(part){
    if(!part)return;
    const i=locations.get(part.id);
    if(i!==undefined){
      if(part.origin==='local-selection'){
        next.parts[i]=structuredClone(part);
        if(part.owner&&!locations.has(part.owner))include(old.get(part.owner));
      }
      return;
    }
    locations.set(part.id,next.parts.length);next.parts.push(structuredClone(part));
    if(part.owner)include(old.get(part.owner));
  }
  for(const p of old.values())if(p.origin==='local-selection')include(p);
  for(const c of previous?.connections??[])if(c.review?.visibleContours){include(old.get(c.part));include(old.get(c.owner));}
}
