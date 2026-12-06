import {bindingProposal} from './structure-commands.mjs';
import {reviewedPart} from './reviewed-part.mjs';
import {sourceFingerprint} from './source-identity.mjs';

export function footStackCandidates(model,side){
  const s=model.structure,mark=s?.limbJointReview?.find(r=>r.name===side+'_ankle');
  if(!['left','right'].includes(side)||!mark||!s.footwearReview||mark.sourceFingerprint!==s.sourceFingerprint)return [];
  return s.parts.flatMap(part=>{
    const r=part.footwearReview,axis=part.anchorCandidates?.find(a=>a.basis==='reviewed-foot-ankle'&&a.root.every((v,i)=>v===mark.xy[i]));
    return part.status!=='rejected'&&part.kind==='accessory'&&part.targets.length===1&&r?.decision==='shoe'&&r.sideHypothesis===side&&axis
      ?[{id:part.id,target:part.targets[0],axis,pixels:r.visiblePixels}]:[];
  });
}

export function bindFootStack(model,index,cmd){
  const {side,parts,note}=cmd,base='foot-stack-'+side,rig=model.rig,structure=model.structure;
  if(!structure?.footwearReview||sourceFingerprint(model)!==structure.sourceFingerprint)throw Error('鞋面证据已过期，请对当前原画重新复核');
  if(typeof note!=='string'||!note.trim())throw Error('请记录同侧绘片、鞋口和踝点的复核意见');
  if(!Array.isArray(parts)||!parts.length||new Set(parts).size!==parts.length)throw Error('请勾选不同的同侧鞋面绘片');
  const candidates=new Map(footStackCandidates(model,side).map(p=>[p.id,p])),chosen=parts.map(id=>candidates.get(id));
  if(chosen.some(p=>!p||!Number.isSafeInteger(p.pixels)||p.pixels<=0))throw Error('选区含有缺少同侧归属或当前踝点证据的绘片');
  if(structure.parts.some(p=>p.id==='review/'+base)||rig.bones?.some(b=>b.id==='auto/review/'+base))throw Error('此脚已有叠绘控制，请编辑现有部件或撤销后重新勾选');
  const targets=chosen.map(p=>p.target),moving=new Set([...(rig.skins??[]),...(rig.curves??[])].map(v=>v.target));
  function check(node,selected,bound){
    if(!Array.isArray(node))return;
    const id=node[1].id,inside=selected||targets.includes(id),controlled=bound||moving.has(id);
    if(inside&&controlled)throw Error('所选绘片与已有蒙皮或曲线范围重叠 '+id);
    for(const child of node.slice(2))check(child,inside,controlled);
  }
  check(model.source.svg,false,false);
  const root=chosen[0].axis.root,total=chosen.reduce((n,p)=>n+p.pixels,0);
  const tip=root.map((_,i)=>chosen.reduce((n,p)=>n+p.pixels*p.axis.tip[i],0)/total);
  const partCommand={op:'structure.part',id:base,kind:'accessory',targets,axis:{root,tip},note};
  const part=reviewedPart(model,index,partCommand),commands=bindingProposal(model,{parameter:cmd.parameter??base},part);
  const bone=commands.find(c=>c.op==='skeleton.set').value;
  for(const k of ['length','angle'])bone[k]=Number(bone[k].toPrecision(14));
  bone.evidence={basis:'reviewed-foot-stack',side,sourceFingerprint:structure.sourceFingerprint,joint:structure.limbJointReview.find(r=>r.name===side+'_ankle'),
    selected:chosen.map(({id,target,axis,pixels})=>({id,target,axis,pixels})),note:note.trim()};
  return [partCommand,...commands];
}
