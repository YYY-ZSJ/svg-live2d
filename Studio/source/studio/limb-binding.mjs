import {setValue} from './change-data.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {svgStructure} from './structure-svg.mjs';
import {sameJointInputs,limbJoints} from './limb-joint-review.mjs';
import {localSpanMethod,overlapMethod,checkSpanEvidence,checkOverlapEvidence,spanPoint,localLimbContact} from './limb-local-pin.mjs';

const segmentName=/^(left|right)-(upper-arm|forearm|thigh|shin)$/;
const methods=new Set(['visible-limb-rgb-pose/1','visible-limb-rgb-pose/2','visible-limb-rgb-pose/3']);
const xy=a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite);
const sha=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);

function validateReport(value,index){
  if(!methods.has(value?.method)||value.space!=='svg-rest-user'||(value.localMethod!=null&&value.localMethod!==localSpanMethod)||
     (value.overlapMethod!=null&&value.overlapMethod!==overlapMethod)||
     !['rgb-rtmpose','rgb-rtmpose-with-local-review','reviewed-reference'].includes(value.jointSource)||!sha(value.sourceFingerprint)||!sha(value.rgbSha256)||
     !xy(value.pixelSize)||value.pixelSize.some(v=>!Number.isSafeInteger(v)||v<1)||!value.axes||Array.isArray(value.axes)||
     !Array.isArray(value.parts)||!Array.isArray(value.joints)||!Array.isArray(value.local))throw Error('缺少肢体观测的原图、关节来源或材料数据');
  const reviews=value.jointReviews??[];
  if(!Array.isArray(reviews)||new Set(reviews.map(r=>r?.name)).size!==reviews.length||
     (reviews.length>0)!==(value.jointSource==='rgb-rtmpose-with-local-review')||
     reviews.some(r=>!limbJoints.includes(r?.name)||!xy(r.xy)||r.sourceFingerprint!==value.sourceFingerprint||typeof r.note!=='string'||!r.note.trim()))throw Error('局部关节观测与输入标记不符');
  const joints=new Map();
  for(const j of value.joints){
    if(typeof j?.name!=='string'||joints.has(j.name)||(j.xy!==null&&!xy(j.xy))||!Number.isFinite(j.response))throw Error('可见二维关节点记录无效');
    const review=reviews.find(r=>r.name===j.name);
    if((j.support==='local-confirmation')!==!!review||review&&(!xy(j.xy)||typeof j.modelSupport!=='string'||(j.modelXY!==null&&!xy(j.modelXY))||
       j.xy.some((v,i)=>Math.abs(v-review.xy[i])>.000051)))throw Error('关节确认与原模型记录不符');
    joints.set(j.name,j.xy);
  }
  if(reviews.some(r=>!joints.has(r.name)))throw Error('测量结果缺少已确认的关节');
  for(const [name,a] of Object.entries(value.axes)){
    if(!segmentName.test(name)||!xy(a?.root)||!xy(a?.tip)||Math.hypot(a.root[0]-a.tip[0],a.root[1]-a.tip[1])<=0||
       !Number.isFinite(a.response)||!Array.isArray(a.joints)||a.joints.length!==2||
       !a.joints.every((id,i)=>joints.get(id)?.every((v,d)=>v===[a.root,a.tip][i][d]))||
       JSON.stringify(a.reviewedJoints??[])!==JSON.stringify(a.joints.filter(id=>reviews.some(r=>r.name===id))))throw Error('肢体参考轴无效 '+name);
  }
  const targets=new Set();
  for(const p of value.parts){
    if(typeof p?.target!=='string'||(index&&!index.has(p.target))||targets.has(p.target)||!Number.isSafeInteger(p.visiblePixels)||p.visiblePixels<=0||
       !['skin','clothing','unknown'].includes(p.kind)||!['candidate','weak-coverage','mixed-or-crossing','insufficient'].includes(p.status)||
       !Array.isArray(p.candidates))throw Error('原画可见肢体绘片无效 '+p?.target);
    targets.add(p.target);
    const segments=new Set();let total=0;
    for(const v of p.candidates){
      if(!Object.hasOwn(value.axes,v.segment)||segments.has(v.segment)||!Number.isSafeInteger(v.votes)||v.votes<=0||
         !Number.isFinite(v.share)||Math.abs(v.share-v.votes/p.visiblePixels)>.000051)throw Error('局部候选投票无效');
      segments.add(v.segment);total+=v.votes;
    }
    if(total>p.visiblePixels||(p.selected!=null&&(!segments.has(p.selected)||p.selected!==p.candidates[0].segment))||
      (p.status==='candidate')!==(p.selected!=null))throw Error('肢体候选与有效选票不一致');
  }
  for(const p of value.local){
    if(!xy(p?.xy)||(p.target!==null&&!targets.has(p.target))||(p.selected!=null&&!Object.hasOwn(value.axes,p.selected)))throw Error('指定位置与局部绘片不符');
    checkSpanEvidence(p,value);
    checkOverlapEvidence(p,value,targets);
  }
}

export function checkLimbOwnership(model,index){
  const measured=model.structure?.limbOwnership;
  if(measured)validateReport(measured,measured.sourceFingerprint===sourceFingerprint(model)?index:null);
}

export function importLimbOwnership(model,index,cmd){
  const record=cmd.value;
  validateReport(record,index);
  if(record.sourceFingerprint!==sourceFingerprint(model))throw Error('肢体观测对应的原图、材质或画幅已变，请重新运行分析');
  if(!sameJointInputs(model,record))throw Error('已确认的关节位置与测量不符，请用当前工程重新测量');
  const value=structuredClone(record);
  return [model.structure?setValue(model,['structure','limbOwnership'],value):
    setValue(model,['structure'],{...svgStructure(model),limbOwnership:value})];
}

export function limbContact(model,cmd){
  const report=model.structure?.limbOwnership,part=report?.parts.find(p=>p.target===cmd.target);
  if(!part||report.sourceFingerprint!==sourceFingerprint(model))throw Error('请先导入当前原画的肢体观察');
  if(!sameJointInputs(model,report))throw Error('已确认的关节位置已改变，请重新测量再绑定');
  if(typeof cmd.note!=='string'||!cmd.note.trim())throw Error('请写明本次局部确认的依据');
  const sample=cmd.pin?spanPoint(report,cmd.target,cmd.pin.point):null;
  const segment=cmd.segment??sample?.selected??part.selected;
  if(!Object.hasOwn(report.axes,segment)||(sample?segment!==sample.selected:!cmd.reviewAlternative&&segment!==part.selected))throw Error('此区域的运动归属尚无可靠候选，可在局部核对后选择参考轴');
  const axis=report.axes[segment];
  const axisSource=axis.reviewedJoints?.length?report.jointSource:report.jointSource==='rgb-rtmpose-with-local-review'?'rgb-rtmpose':report.jointSource;
  const kind=cmd.kind??part.kind;
  if(!['clothing','skin','accessory'].includes(kind))throw Error('请确认材料属于皮肤、衣物或饰品');
  const commands=[],bone=cmd.bone??'limb-fit/'+segment;
  const existing=(model.rig.bones??[]).find(b=>b.id===bone);
  if(cmd.bone&&!existing)throw Error('指定的既有运动骨不存在');
  if(!cmd.bone){
    const parameter=cmd.parameter??'limb-'+segment;
    if(existing){
      const origin=existing.evidence;
      if(!methods.has(origin?.basis)||origin.sourceFingerprint!==report.sourceFingerprint||origin.segment!==segment||
         origin.rgbSha256!==report.rgbSha256||origin.jointSource!==axisSource||
         JSON.stringify(origin.axis)!==JSON.stringify([axis.root,axis.tip]))throw Error('此骨已有其他来源，请明确选择参考骨或另建控制');
      if(!existing.drivers?.angle?.some(d=>d.parameter===parameter))throw Error('已有肢体骨使用不同参数，请指定对应参数或明确选择参考骨');
    }else{
      if(!Object.hasOwn(model.rig.parameters,parameter))commands.push({op:'param.set',id:parameter,value:{min:-25,max:25,default:0,unit:'°'}});
      const [x,y]=axis.root,dx=axis.tip[0]-x,dy=axis.tip[1]-y;
      commands.push({op:'skeleton.set',value:{id:bone,parent:null,x,y,length:Math.hypot(dx,dy),angle:Math.atan2(dy,dx)*180/Math.PI,
        drivers:{angle:[{parameter,gain:1}]},evidence:{basis:report.method,jointSource:axisSource,segment,
          axis:[axis.root,axis.tip],sourceFingerprint:report.sourceFingerprint,rgbSha256:report.rgbSha256}}});
    }
  }
  let partId=cmd.part;
  if(!partId){
    const label='limb/'+part.target;
    partId='review/'+label;
    const previous=model.structure.parts.find(p=>p.id===partId);
    if(previous){
      if(previous.targets.length!==1||previous.targets[0]!==part.target||previous.kind!==kind)throw Error('已有部件归属发生变化，请显式选择已确认的部件');
      if(previous.confirmation?.sourceFingerprint!==report.sourceFingerprint)commands.push({op:'structure.confirm',id:partId,value:{kind},note:cmd.note});
    }else commands.push({op:'structure.part',id:label,targets:[part.target],kind,note:cmd.note});
  }
  const local=sample?localLimbContact(model,cmd,sample,bone,commands):null;
  commands.push({op:'structure.bindContact',id:partId,target:part.target,binding:local?.binding??{mode:'rigid',bone},replace:cmd.replace,note:cmd.note,
    limbChoice:{segment,existingBone:!!cmd.bone,...(local?{point:sample.xy,vertex:local.vertex}:{})}});
  return commands;
}
