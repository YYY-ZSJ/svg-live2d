import {setValue,removeValue} from './change-data.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {svgStructure} from './structure-svg.mjs';

export const limbJoints=['left','right'].flatMap(side=>['shoulder','elbow','wrist','hip','knee','ankle'].map(end=>side+'_'+end));
const position=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const inside=(p,[x,y,w,h])=>p[0]>=x&&p[0]<=x+w&&p[1]>=y&&p[1]<=y+h;
function validWindows(rows,view){
  if(!Array.isArray(rows))return [];
  return rows.filter(w=>position(w?.point)&&inside(w.point,view)&&Array.isArray(w.bounds)&&w.bounds.length===4&&
    w.bounds.every(Number.isFinite)&&w.bounds[0]<=w.point[0]&&w.point[0]<w.bounds[2]&&
    w.bounds[1]<=w.point[1]&&w.point[1]<w.bounds[3]&&typeof w.source==='string'&&Number.isSafeInteger(w.pixels)&&w.pixels>0);
}
export function footwearLandmarks(model,fp){
  const structure=model.structure;
  if(!structure||structure.sourceFingerprint!==fp)return null;
  const report=structure.footwearReview;
  if(!report){
    const old=structure.lastFootwearLandmarks;
    if(old?.sourceFingerprint!==fp||old.space!=='svg-rest-user'||!old.joints||
       !Object.values(old.joints).every(j=>position(j?.xy)))return null;
    return old.paintWindows?{...old,paintWindows:validWindows(old.paintWindows,model.view)}:old;
  }
  const context=report.context,size=context?.captureSize??structure.reference?.pixelSize;
  if(!position(size)||size.some(v=>v<=0))return null;
  const [x,y,w,h]=model.view,joints={};
  for(const side of ['left','right']){
    const entry=context.ankles?.[side],raw=entry?.review?entry.modelObservation:entry;
    if(position(raw?.xy))joints[side+'_ankle']={xy:[x+raw.xy[0]*w/size[0],y+raw.xy[1]*h/size[1]],
      captureXY:[...raw.xy],response:raw.response};
  }
  const both=joints.left_ankle&&joints.right_ankle;
  const separationPixels=both?Math.hypot(...joints.left_ankle.captureXY.map((v,i)=>v-joints.right_ankle.captureXY[i])):null;
  const evidence=context.paintWindowEvidence;
  const windows=evidence?.space==='svg-rest-user'&&evidence.basis==='paired-shoe-votes-without-observed-ankles'
    ?validWindows(evidence.windows,model.view):[];
  return {sourceFingerprint:fp,space:'svg-rest-user',captureSize:size,joints,separationPixels,
    ...(windows.length?{paintWindows:windows}:{}),weightsSha256:report.weightsSha256};
}
export function checkJointReviews(model){
  const rows=model.structure?.limbJointReview??[],seen=new Set(),fingerprint=sourceFingerprint(model);
  if(!Array.isArray(rows))throw Error('肢体关节确认应为数组');
  for(const r of rows){
    if(!limbJoints.includes(r?.name)||seen.has(r.name)||!position(r.xy)||typeof r.note!=='string'||!r.note.trim()||
       !/^[a-f0-9]{64}$/.test(r.sourceFingerprint)||!Number.isSafeInteger(r.revision)||r.revision<0||
       (r.sourceFingerprint===fingerprint&&!inside(r.xy,model.view)))throw Error('肢体关节的原画位置或判断依据无效');
    seen.add(r.name);
  }
}
export const currentJointReviews=(model,fp)=> (model.structure?.limbJointReview??[]).filter(r=>r.sourceFingerprint===fp);
function positions(rows){
  return [...rows].sort((a,b)=>a.name.localeCompare(b.name)).map(r=>[r.name,...r.xy]);
}
export function sameJointInputs(model,report){
  return JSON.stringify(positions(currentJointReviews(model,report.sourceFingerprint)))===
    JSON.stringify(positions(report.jointReviews??[]));
}

function clearFootwearCandidates(model,fp){
  const changes=[];
  const structure=model.structure;
  if(structure.footwearReview){
    const observation=footwearLandmarks(model,fp);
    if(observation)changes.push(setValue(model,['structure','lastFootwearLandmarks'],observation));
  }
  for(const [i,p] of model.structure.parts.entries()){
    if(!p.footwearReview||['confirmed','rejected'].includes(p.status))continue;
    const {footwearReview,...rest}=p,next={...rest,...footwearReview.original};
    if(next.anchorCandidates)next.anchorCandidates=next.anchorCandidates.filter(a=>!['predicted-foot-ankle','reviewed-foot-ankle'].includes(a.basis));
    changes.push(setValue(model,['structure','parts',i],next));
  }
  if(model.structure.footwearReview)changes.push(removeValue(model,['structure','footwearReview']));
  return changes;
}

export function planJointReview(model,cmd){
  const {name,xy,note}=cmd;
  if(!limbJoints.includes(name))throw Error('请选择人物自身左或右的肢体关节');
  const fp=sourceFingerprint(model),old=model.structure?.limbJointReview??[],rows=old.filter(r=>r.name!==name);
  if(xy===null){
    if(rows.length===old.length)throw Error('这个关节没有已保存的局部确认');
  }else{
    if(!position(xy)||!inside(xy,model.view)||typeof note!=='string'||!note.trim())throw Error('请选择原画内的关节位置并填写依据');
    rows.push({name,xy:[...xy],note:note.trim(),sourceFingerprint:fp,revision:model.revision});
  }
  if(!model.structure)return [setValue(model,['structure'],{...svgStructure(model),limbJointReview:rows})];
  const changes=[setValue(model,['structure','limbJointReview'],rows)];
  if(name.endsWith('_ankle'))changes.push(...clearFootwearCandidates(model,fp));
  return changes;
}
