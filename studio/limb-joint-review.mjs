import {setValue} from './change-data.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {svgStructure} from './structure-svg.mjs';

export const limbJoints=['left','right'].flatMap(side=>['shoulder','elbow','wrist','hip','knee','ankle'].map(end=>side+'_'+end));
const position=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const inside=(p,[x,y,w,h])=>p[0]>=x&&p[0]<=x+w&&p[1]>=y&&p[1]<=y+h;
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
  return [model.structure?setValue(model,['structure','limbJointReview'],rows):
    setValue(model,['structure'],{...svgStructure(model),limbJointReview:rows})];
}
