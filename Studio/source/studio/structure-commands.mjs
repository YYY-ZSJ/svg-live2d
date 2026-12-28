import {addLocalContinuation} from './hair-endpoints.mjs';
import {exclusiveContinuation,validContinuation,visibleConnectionEnds} from './hair-continuation.mjs';
import {listSplice,setValue} from './change-data.mjs';
import {svgStructure} from './structure-svg.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {curveProposal,curveIdFor} from './modeling-structure-bind.mjs';
import {at,invert,mul} from './geometry.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {reviewRecord,reviewedPart,reviewedRoot,preserveReviewedParts} from './reviewed-part.mjs';
import {applyPaintSuggestions,currentPaintSeeds} from './paint-suggestions.mjs';
import {checkPaintWitnesses,paintConflict,planPaintWitness,witnessKinds} from './paint-witness.mjs';
import {checkNativeOrders,planNativeOrders} from './structure-native-orders.mjs';
import {checkSourceStrokes,importStrokeRecord} from './source-stroke-record.mjs';
import {importNativePairs} from './native-pair-record.mjs';
import {reviewRidge,recordRidgePaint} from './ridge-pair-review.mjs';
import {checkSurfaceSpans,reviewSurfaceSpan} from './surface-span-record.mjs';
import {reviewHairMaterials} from './hair-material-review.mjs';
import {checkLimbOwnership,importLimbOwnership} from './limb-binding.mjs';
import {checkJointReviews,planJointReview} from './limb-joint-review.mjs';

const supported=new Set(['skin','body','face','hair','strand','clothing','accessory','unknown','background']);
const interval=a=>Array.isArray(a)&&a.length===4&&a.every(Number.isFinite)&&a[0]<=a[2]&&a[1]<=a[3];
// A null fingerprint records an older decision whose source cannot be established.
const reviewFingerprint=(review,structure)=>Object.hasOwn(review??{},'sourceFingerprint')?review.sourceFingerprint:structure?.sourceFingerprint??null;
export function checkStructure(model,index) {
  const s=model.structure;if(!s)return;
  checkPaintWitnesses(model,index);
  checkSurfaceSpans(model,index);
  checkSourceStrokes(model,index);
  checkLimbOwnership(model,index);
  if(s.limbJointReview)checkJointReviews(model);
  for(const cache of [s.nativeOrders,s.materialOrders,s.borderDepth])if(cache)checkNativeOrders(cache,cache.sourceFingerprint===sourceFingerprint(model)?index:null);
  if(s.schema!==1||s.space!=='svg-rest-user'||s.sourceHash!==model.source.sha256||!Array.isArray(s.parts))throw Error('结构数据版本、坐标或原图不符');
  const ids=new Set();
  for(const p of s.parts){
    if(typeof p.id!=='string'||!p.id||ids.has(p.id)||!supported.has(p.kind)||!['unknown','candidate','confirmed','rejected'].includes(p.status))throw Error('部件身份或状态无效 '+p.id);
    ids.add(p.id);
    if(!Array.isArray(p.targets)||!p.targets.length||!Array.isArray(p.visible?.targets)||!Array.isArray(p.completion?.targets)||
      ![...p.targets,...p.visible.targets,...p.completion.targets].every(id=>index.has(id)))throw Error('部件引用的 SVG 对象丢失 '+p.id);
    if(p.bounds&&!interval(p.bounds))throw Error('部件范围无效 '+p.id);
    for(const axis of [...(p.axis?[p.axis]:[]),...(p.anchorCandidates??[])]) {
      if(![axis.root,axis.tip].every(v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)))throw Error('附着轴无效 '+p.id);
    }
    if(!Array.isArray(p.evidence)||!Number.isFinite(p.confidence)||p.confidence<0||p.confidence>1)throw Error('缺少部件归属依据 '+p.id);
  }
  const byId=new Map(s.parts.map(p=>[p.id,p]));
  for(const p of s.parts){
    const seen=new Set([p.id]);let parent=p.owner;
    while(parent!=null){if(seen.has(parent)||!ids.has(parent))throw Error('逻辑归属引用无效 '+p.id);seen.add(parent);parent=byId.get(parent).owner;}
  }
  const confirmed=[];
  for(const c of s.connections??[]){
    if(!ids.has(c.part)||(c.owner!=null&&!ids.has(c.owner)))throw Error('连接缺少部件');
    if(c.type!=='strand-continuation'||!Object.hasOwn(c,'ends'))continue;
    if(!validContinuation(c))throw Error('发束连接端点或隐藏曲线无效 '+c.id);
    if(c.status==='confirmed'){
      if(confirmed.some(previous=>exclusiveContinuation(previous,c)))throw Error('同一可见端点有两个已确认续线 '+c.id);
      confirmed.push(c);
    }
  }
}
export function planStructure(model,index,cmd) {
  if(cmd.op==='structure.paintWitness')return planPaintWitness(model,index,cmd);
  if(cmd.op==='structure.applyPaintSuggestions')return applyPaintSuggestions(model,cmd);
  if(cmd.op==='structure.strokeImport')return importStrokeRecord(model,index,cmd);
  if(cmd.op==='structure.nativePairImport')return importNativePairs(model,index,cmd.value);
  if(cmd.op==='structure.ridgeReview')return reviewRidge(model,index,cmd);
  if(cmd.op==='structure.ridgePaintImport')return recordRidgePaint(model,index,cmd.value);
  if(cmd.op==='structure.spanReview')return reviewSurfaceSpan(model,index,cmd);
  if(cmd.op==='structure.pairMaterials')return reviewHairMaterials(model,index,cmd);
  if(cmd.op==='structure.limbImport')return importLimbOwnership(model,index,cmd);
  if(cmd.op==='structure.limbJoint')return planJointReview(model,cmd);
  const native=planNativeOrders(model,index,cmd);if(native)return native;
  if(cmd.op==='structure.addContinuation')return addLocalContinuation(model,cmd);
  if(cmd.op==='structure.part'){
    const part=reviewedPart(model,index,cmd),current=model.structure??svgStructure(model);
    if(!model.structure)return [setValue(model,['structure'],{...current,parts:[...current.parts,part]})];
    const i=current.parts.findIndex(p=>p.id===part.id);
    return [listSplice(model,['structure','parts'],i<0?current.parts.length:i,i<0?0:1,[part])];
  }
  const analyze=cmd.op==='structure.analyze';
  if(analyze||cmd.op==='structure.import') {
    const next=analyze?svgStructure(model):structuredClone(cmd.value);
    if(next.sourceHash!==model.source.sha256 || next.sourceRevision!==model.revision)throw Error('结构候选的输入工程已变更，请重新分析');
    if(!analyze){
      if(!next.sourceFingerprint)throw Error('旧候选缺少源指纹，请对当前工程重新分析');
      if(next.sourceFingerprint!==sourceFingerprint(model))throw Error('候选与当前 SVG、画幅或资源内容不同，请重新分析');
    }
    const confirmed=new Map((model.structure?.parts??[]).filter(p=>['confirmed','rejected'].includes(p.status)).map(p=>[p.id,p]));
    next.parts=next.parts.map(p=>{
      const old=confirmed.get(p.id);
      if(!old||old.targets.join('\n')!==p.targets.join('\n'))return p;
      const merged={...p,...old,confirmation:{...old.confirmation,sourceFingerprint:reviewFingerprint(old.confirmation,model.structure)}};
      const prior=old.inference;
      // A first rescan after review may reproduce the inference already stored with the decision.
      if(analyze&&!old.latestInference&&prior?.sourceFingerprint===next.sourceFingerprint&&
        prior.kind===p.kind&&prior.confidence===p.confidence&&JSON.stringify(prior.evidence)===JSON.stringify(p.evidence))return merged;
      merged.latestInference={kind:p.kind,confidence:p.confidence,evidence:p.evidence};
      return merged;
    });
    preserveReviewedParts(model.structure,next);
    if(model.structure?.ridgeReviews)next.ridgeReviews=model.structure.ridgeReviews;
    else delete next.ridgeReviews;
    if(model.structure?.sourceStrokes)next.sourceStrokes=model.structure.sourceStrokes;
    else delete next.sourceStrokes;
    if(model.structure?.limbOwnership)next.limbOwnership=model.structure.limbOwnership;
    else delete next.limbOwnership;
    if(model.structure?.limbJointReview)next.limbJointReview=model.structure.limbJointReview;
    else delete next.limbJointReview;
    for(const key of ['nativeOrders','materialOrders','borderDepth','spanReviews','paintWitnesses']){
      if(model.structure?.[key])next[key]=model.structure[key];else delete next[key];
    }
    const reviewed=new Map((model.structure?.connections??[]).filter(c=>c.id&&c.review).map(c=>[c.id,c]));
    next.connections=(next.connections??[]).map(c=>{
      const prior=reviewed.get(c.id);
      return prior&&prior.part===c.part&&prior.owner===c.owner?{...c,status:prior.status,
        review:{...prior.review,sourceFingerprint:reviewFingerprint(prior.review,model.structure)}}:c;
    });
    const nextIds=new Set(next.connections.map(c=>c.id));
    for(const [id,prior] of reviewed){
      if(!nextIds.has(id)&&prior.review?.visibleContours)next.connections.push({...structuredClone(prior),currentInference:'not-reproduced'});
    }
    // Compare the complete merged result before setValue clones either side of the history entry.
    const previous=model.structure;
    if(analyze&&previous?.sourceFingerprint===next.sourceFingerprint&&
      JSON.stringify({...next,sourceRevision:previous.sourceRevision})===JSON.stringify(previous))return [];
    return [setValue(model,['structure'],next)];
  }
  if(cmd.op==='structure.connection'){
    const s=model.structure,i=cmd.id?(s?.connections??[]).findIndex(c=>c.id===cmd.id):cmd.index;
    if(!s || !Number.isInteger(i)||i<0||i>=(s.connections??[]).length||!['confirmed','rejected','candidate'].includes(cmd.status))throw Error('连接复核目标或状态无效');
    if(cmd.status==='confirmed'){
      const conflict=s.connections.find((c,j)=>j!==i&&c.status==='confirmed'&&exclusiveContinuation(c,s.connections[i]));
      if(conflict)throw Error('此发束端点已有已确认续线，请先撤回 '+conflict.id);
    }
    const connection=s.connections[i],prior=connection.review;
    const review={...prior,...reviewRecord(model,cmd,prior?.note)},current=review.sourceFingerprint;
    if(connection.type==='strand-continuation'&&connection.ends){
      // A decision about an old source must not silently make its stored contour evidence current.
      const recent=connection.currentInference!=='not-reproduced'&&s.sourceFingerprint===current
        && (connection.hypothesis!=='local-proposal'||prior?.sourceFingerprint===current);
      review.sourceFingerprint=recent?s.sourceFingerprint:prior?.sourceFingerprint??s.sourceFingerprint;
      review.decisionFingerprint=current;
      if(cmd.status==='confirmed'){
        if(review.sourceFingerprint!==current)throw Error('续线的可见端点依据已过期，请重新分析当前原图');
        const traces=recent?visibleConnectionEnds(s,connection):prior?.visibleContours;
        if(traces?.length!==2||!traces.every(Boolean))throw Error('缺少原图可见端点，请重新分析');
        review.visibleContours=traces.map(t=>({id:t.id,points:structuredClone(t.points),
          ...(connection.nativePairScope?{localToRoot:structuredClone(t.localToRoot)}:{})}));
      }
    }
    const next={...connection,status:cmd.status,review};
    return [setValue(model,['structure','connections',i],next)];
  }
  if(cmd.op!=='structure.confirm'&&cmd.op!=='structure.reject')return null;
  const parts=model.structure?.parts??[],i=parts.findIndex(p=>p.id===cmd.id);
  if(i<0)throw Error('找不到候选部件 '+cmd.id);
  const old=parts[i], value=cmd.value??{}, allowed=['kind','owner','targets','axis','completion','bounds','visible'];
  if(Object.keys(value).some(k=>!allowed.includes(k)))throw Error('未识别的局部确认字段');
  const inference=old.origin==='local-selection'?null:old.inference??{kind:old.kind,owner:old.owner??null,axis:old.axis??null,
    confidence:old.confidence,evidence:old.evidence,sourceFingerprint:model.structure.sourceFingerprint??null};
  const record={...old,...structuredClone(value),inference,status:cmd.op==='structure.confirm'?'confirmed':'rejected',confirmation:reviewRecord(model,cmd)};
  return [setValue(model,['structure','parts',i],record)];
}
export function boundsAxis(bounds){
  if(!bounds)return null;
  const [left,top,right,bottom]=bounds,x=(left+right)/2;
  return {root:[x,top],tip:[x,bottom],basis:'extent-hypothesis'};
}
// Older projects stored full precision. Canonicalize only these two trigonometric results.
export function bindingPrecision({angle,length}){
  return {angle:Number(angle.toPrecision(14)),length:Number(length.toPrecision(14))};
}
// Generated proposals are ordinary document commands. Preview, batch commit and undo use the same path.
export function bindingProposal(model,cmd,part=model.structure?.parts.find(p=>p.id===cmd.id)) {
  if(!part||part.status==='rejected'||part.kind==='unknown'||part.kind==='background')throw Error('请先确认该部件的可动归属');
  const fingerprint=sourceFingerprint(model);
  const marks=witnessKinds(model.structure?.paintWitnesses,fingerprint,model.source.svg);
  if(part.status==='candidate'&&paintConflict(marks,part))
    throw Error('原画局部材质与整件候选有冲突，请先核对同一运动的部件，或对该绘片使用局部蒙皮');
  if(reviewFingerprint(part.confirmation,model.structure)!==fingerprint)throw Error('部件的几何、画幅或资源依据已变更或缺失，请重新分析或局部确认此部件');
  if(part.axis?.rootJoint){
    const joint=reviewedRoot(model,part.axis.rootJoint,fingerprint);
    if(!joint.xy.every((v,i)=>v===part.axis.root[i]))throw Error('关节位置已修订，请用当前关节更新此部件的轴后重新应用绑定');
  }
  if(part.status==='candidate'&&part.appearanceSuggestion&&!currentPaintSeeds(part.appearanceSuggestion,id=>model.structure.parts.find(p=>p.id===id),fingerprint,marks))
    throw Error('参考部件的确认已变化，请重新检查建议或确认该绘片');
  const control=cmd.control??'rigid',id='auto/'+part.id,param=cmd.parameter??'motion',commands=[];
  if(!['rigid','curve'].includes(control))throw Error('绑定方式应为 rigid 或 curve');
  const targets=new Set(part.targets);
  for(const curve of model.rig.curves??[])if(!targets.has(curve.target)&&curve.id===curveIdFor(part,curve.target))commands.push({op:'curve.remove',id:curve.id});
  for(const skin of model.rig.skins??[])if(!targets.has(skin.target)&&skin.id===id+'/'+skin.target)commands.push({op:'skin.remove',id:skin.id});
  if(!Object.hasOwn(model.rig.parameters,param)){
    const limit=Math.max(20,Math.ceil(Math.abs(cmd.poseAngle??0)));
    commands.push({op:'param.set',id:param,value:{min:-limit,max:limit,label:param,unit:'°'},initial:0});
  }
  if(control==='curve')return commands.concat(curveProposal(model,part,cmd,id,param));
  for(const target of part.targets){const cid=curveIdFor(part,target);if((model.rig.curves??[]).some(c=>c.id===cid))commands.push({op:'curve.remove',id:cid});}
  const axis=part.axis??boundsAxis(part.bounds);
  if(!axis)throw Error('缺少几何依据，局部确认中可指定 axis.root 和 axis.tip');
  let root=axis.root,tip=axis.tip;
  const parent=cmd.parentBone??null;
  if(parent){
    // The parent bind transform is independent of constraints, including SVG path guides.
    const {world,delta}=makeSkeleton({...model.rig,constraints:[]})(model.pose);
    if(!world.has(parent))throw Error('运动父骨不存在 '+parent);
    const toLocal=mul(invert(world.get(parent)),delta.get(parent));
    root=at(toLocal,root);tip=at(toLocal,tip);
  }
  const [x,y]=root, length=Math.hypot(tip[0]-x,tip[1]-y);
  if(!Number.isFinite(length)||length<=0)throw Error('轴线长度无效');
  // atan2 and hypot may differ in their last bits across browser and CLI math libraries.
  const angle=Math.atan2(tip[1]-y,tip[0]-x)*180/Math.PI;
  commands.push({op:'skeleton.set',value:{id,parent,x,y,...bindingPrecision({angle,length}),
    drivers:{angle:[{parameter:param,gain:cmd.gain??1}]},evidence:axis.basis}});
  for(const target of part.targets)commands.push({op:'skin.set',value:{id:id+'/'+target,target,weights:{[id]:1},evidence:part.status}});
  return commands;
}
