import {setValue} from './change-data.mjs';
import {digestText} from './resource-digest.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {svgStructure} from './structure-svg.mjs';

const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

export function oneRidgeObservation(report,front,pair){
  const {basis,sourceFingerprint,sourceRevision,condition,view,pixelSize,rgbSha256}=report;
  return {basis,sourceFingerprint,sourceRevision,condition,view,pixelSize,rgbSha256,region:front.region,
    visibleFrontId:front.visibleFrontId??null,...pair};
}

export function reviewRidge(model,index,cmd){
  const saved=cmd.id&&model.structure?.ridgeReviews?.find(r=>r.id===cmd.id);
  const v=saved?saved.observation:cmd.value,fp=sourceFingerprint(model);
  if(!v||cmd.id&&!saved||!saved&&v.sourceRevision!==model.revision||v.sourceFingerprint!==fp)throw Error('画稿或版本已经改变，请重新测量 RGB');
  if(!['rgb-whole-frame','operator-point'].includes(v.condition)||v.basis!=='rgb-visible-ridges'||
     !Array.isArray(v.view)||JSON.stringify(v.view)!==JSON.stringify(model.view)||
     !point(v.pixelSize)||!v.pixelSize.every(n=>Number.isInteger(n)&&n>0&&n<=1536)||
     !Array.isArray(v.region)||v.region.length!==4||!v.region.every(Number.isInteger)||
     v.region.some(n=>n<0)||v.region[2]<=0||v.region[3]<=0||v.region[0]+v.region[2]>v.pixelSize[0]||v.region[1]+v.region[3]>v.pixelSize[1]||
     !/^[0-9a-f]{64}$/.test(v.rgbSha256)||!['inferred','alternative'].includes(v.status)||
     !Number.isFinite(v.cost)||!Array.isArray(v.cubic)||v.cubic.length!==4||!v.cubic.every(point)||
     !Array.isArray(v.pieces)||v.pieces.length!==2||v.visibleFrontId!=null&&!index.has(v.visibleFrontId))
    throw Error('RGB 观察的取景、证据或配对无效');
  for(const [i,p] of v.pieces.entries()){
    if(![0,1].includes(p.end)||!['dark','light'].includes(p.contrast)||!Array.isArray(p.points)||p.points.length<2||
       !p.points.every(point)||distance(p.points.at(p.end?-1:0),v.cubic[i?3:0])>1e-5||
       p.visibleOwner!=null&&!index.has(p.visibleOwner)||!Number.isFinite(p.visibleOwnerShare)||
       p.visibleOwnerShare<0||p.visibleOwnerShare>1)throw Error('配对和可见线段没有接在相同端点');
  }
  if(!['plausible','uncertain','rejected'].includes(cmd.decision)||!cmd.note?.trim())throw Error('请保存局部判断与依据');
  const id=digestText(JSON.stringify([fp,v.rgbSha256,v.condition,v.cubic,v.region]));
  const observation=structuredClone(v);
  const row={id,observation,decision:cmd.decision,note:cmd.note.trim(),source:'operator-review',
    semanticHair:'unknown',hiddenPaint:'unknown',reviewedAtRevision:model.revision};
  const structure=model.structure??svgStructure(model);
  const prior=structure.ridgeReviews??[];
  return [setValue(model,['structure'],{...structure,ridgeReviews:[...prior.filter(r=>r.id!==id),row]})];
}

export function matchingNativePair(v,native){
  if(v.sourceFingerprint!==native.sourceFingerprint||v.sourceRevision!==native.sourceRevision||
     !v.visibleFrontId||v.visibleFrontId!==native.foreground)throw Error('两次观测使用的原画或前件不同');
  const targets=v.pieces.map(p=>p.visibleOwner);
  if(targets.some((id,i)=>!id||v.pieces[i].visibleOwnerShare<.65)||targets[0]===targets[1])return null;
  const tolerance=6*Math.max(v.view[2]/v.pixelSize[0],v.view[3]/v.pixelSize[1]);
  const matching=native.connections.filter(c=>[false,true].some(reverse=>{
    const ids=reverse?[c.owner,c.part]:[c.part,c.owner],ends=reverse?[c.cubic[3],c.cubic[0]]:[c.cubic[0],c.cubic[3]];
    return targets.every((id,i)=>id===ids[i]&&distance(ends[i],v.cubic[i?3:0])<=tolerance);
  }));
  return matching.length===1?matching[0]:null;
}
