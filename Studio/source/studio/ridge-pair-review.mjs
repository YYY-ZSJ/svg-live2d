import {setValue} from './change-data.mjs';
import {digestText} from './resource-digest.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {svgStructure} from './structure-svg.mjs';

const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

export function oneRidgeObservation(report,front,pair){
  const {basis,sourceFingerprint,sourceRevision,condition,view,pixelSize,rgbSha256}=report;
  return {basis,sourceFingerprint,sourceRevision,condition,view,pixelSize,rgbSha256,method:report.method??'ridges',region:front.region,
    visibleFrontId:front.visibleFrontId??null,...pair};
}

export function reviewRidge(model,index,cmd){
  const saved=cmd.id&&model.structure?.ridgeReviews?.find(r=>r.id===cmd.id);
  const v=saved?saved.observation:cmd.value,fp=sourceFingerprint(model);
  if(!v||cmd.id&&!saved||!saved&&v.sourceRevision!==model.revision||v.sourceFingerprint!==fp)throw Error('画稿或版本已经改变，请重新测量 RGB');
  if(!['rgb-whole-frame','operator-point'].includes(v.condition)||v.basis!=='rgb-visible-ridges'||
     !['ridges','contour-contacts','semantic-contacts','semantic-supported'].includes(v.method??'ridges')||
     !Array.isArray(v.view)||JSON.stringify(v.view)!==JSON.stringify(model.view)||
     !point(v.pixelSize)||!v.pixelSize.every(n=>Number.isInteger(n)&&n>0&&n<=1536)||
     !Array.isArray(v.region)||v.region.length!==4||!v.region.every(Number.isInteger)||
     v.region.some(n=>n<0)||v.region[2]<=0||v.region[3]<=0||v.region[0]+v.region[2]>v.pixelSize[0]||v.region[1]+v.region[3]>v.pixelSize[1]||
     !/^[0-9a-f]{64}$/.test(v.rgbSha256)||!['inferred','alternative'].includes(v.status)||
     !Number.isFinite(v.cost)||!Array.isArray(v.cubic)||v.cubic.length!==4||!v.cubic.every(point)||
     !Array.isArray(v.pieces)||v.pieces.length!==2||v.visibleFrontId!=null&&!index.has(v.visibleFrontId))
    throw Error('RGB 观察的取景、证据或配对无效');
  for(const [i,p] of v.pieces.entries()){
    if(![0,1].includes(p.end)||!['dark','light'].includes(p.contrast)||!Array.isArray(p.paint)||
       p.paint.length!==3||!p.paint.every(n=>Number.isFinite(n)&&n>=0&&n<=255)||!Array.isArray(p.points)||p.points.length<2||
       !p.points.every(point)||distance(p.points.at(p.end?-1:0),v.cubic[i?3:0])>1e-5||
       p.visibleOwner!=null&&!index.has(p.visibleOwner)||!Number.isFinite(p.visibleOwnerShare)||
       p.visibleOwnerShare<0||p.visibleOwnerShare>1)throw Error('配对和可见线段没有接在相同端点');
  }
  if(['semantic-contacts','semantic-supported'].includes(v.method))validateMaterialSides(v);
  if(!['plausible','uncertain','rejected'].includes(cmd.decision)||!cmd.note?.trim())throw Error('请保存局部判断与依据');
  const key=[fp,v.rgbSha256,v.condition,v.cubic,v.region];if(v.method&&v.method!=='ridges')key.push(v.method);
  const id=digestText(JSON.stringify(key));
  const observation=structuredClone(v);
  const structure=model.structure??svgStructure(model),prior=structure.ridgeReviews??[];
  const measured=prior.find(r=>r.id===id)?.nativeObservation;
  const row={id,observation,decision:cmd.decision,note:cmd.note.trim(),source:'operator-review',
    semanticHair:'unknown',hiddenPaint:'unknown',reviewedAtRevision:model.revision,
    ...(measured?{nativeObservation:measured}:{})};
  return [setValue(model,['structure'],{...structure,ridgeReviews:[...prior.filter(r=>r.id!==id),row]})];
}

function validateMaterialSides(v){
  const e=v.semanticEvidence,kinds=new Set(['unknown','hair','accessory','face','skin','clothing','body']);
  if(!e||!/^[0-9a-f]{64}$/.test(e.weightsSha256)||!['hair-supported','competing-material','unknown'].includes(e.status)||
    !Number.isInteger(e.minimumPixels)||e.minimumPixels<1||!Number.isFinite(e.minimumShare)||e.minimumShare<=.5||e.minimumShare>1||
    !Array.isArray(e.sides)||e.sides.length!==2||e.sides.some(s=>!s||typeof s.votes!=='object'||!s.votes||
      !kinds.has(s.supported)||!Number.isInteger(s.samples)||s.samples<0||Array.isArray(s.votes)||
      Object.entries(s.votes).some(([k,n])=>!kinds.has(k)||!Number.isInteger(n)||n<=0)||
      Object.values(s.votes).reduce((sum,n)=>sum+n,0)!==s.samples))throw Error('两侧可见线段缺少有效的模型票数');
  for(const s of e.sides){
    const winner=Object.entries(s.votes).find(([k,n])=>k!=='unknown'&&n>=e.minimumPixels&&n>=s.samples*e.minimumShare);
    if((winner?.[0]??'unknown')!==s.supported)throw Error('材质结论与该侧记录的票数不一致');
  }
  const sides=e.sides.map(s=>s.supported);
  const status=sides.every(k=>k==='hair')?'hair-supported':sides.every(k=>k!=='hair'&&k!=='unknown')?'competing-material':'unknown';
  if(e.status!==status||v.demotedByVisibleMaterial&&(status!=='competing-material'||v.status!=='alternative'))throw Error('模型材质和候选状态不一致');
  if(v.method==='semantic-supported'&&v.status==='inferred'&&status!=='hair-supported')throw Error('此模式需要两侧均有头发材质证据');
}

export function recordRidgePaint(model,index,value){
  const rows=model.structure?.ridgeReviews??[],i=rows.findIndex(r=>r.id===value?.reviewId),row=rows[i];
  if(!row||value.basis!=='native-front-removal'||value.sourceRevision!==model.revision||
     value.sourceFingerprint!==sourceFingerprint(model)||value.sourceFingerprint!==row.observation.sourceFingerprint)
    throw Error('材质核对已过期或对应像素判断丢失');
  const v=row.observation,kind=value.status;
  if(!['existing-paint','transparent-opening','unresolved'].includes(kind)||value.front!==v.visibleFrontId||
     !point(value.pixelSize)||value.pixelSize.some((n,j)=>n!==v.pixelSize[j])||typeof value.reason!=='string'||
     value.target!=null&&!index.has(value.target))throw Error('原稿材质核对记录无效');
  const route=value.nativePixelRoute;
  if(kind!=='unresolved'&&(!value.bothEndsConnectedAfterLift||!Number.isInteger(value.connectedAreaInsideFrontPx)||
     value.connectedAreaInsideFrontPx<1||!Number.isInteger(value.testedCubicSamplesInsideFront)||value.testedCubicSamplesInsideFront<1||
     !Number.isFinite(value.fractionWithExpectedSource)||value.fractionWithExpectedSource<0||value.fractionWithExpectedSource>1||
     value.inferredCubicPass!==(value.fractionWithExpectedSource>=.8)||!Array.isArray(route?.points)||route.points.length<2||
     !route.points.every(point)||!Number.isInteger(route.samples)||route.samples<route.points.length||
     !Number.isFinite(route.lengthPx)||route.lengthPx<=0||!Number.isFinite(route.maximumTipClearancePx)||route.maximumTipClearancePx>6||
     (kind==='transparent-opening')!==(value.target===null)||!v.pieces.every(p=>p.visibleOwner===value.target)))
    throw Error('实际显露区与两端来源不足以支撑该结论');
  return [setValue(model,['structure','ridgeReviews',i],{...row,nativeObservation:structuredClone(value)})];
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
