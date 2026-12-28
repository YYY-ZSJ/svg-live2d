import {fields} from './ai-cues.mjs';
import {strokeTrials} from './weight-motion-preview.mjs';
import {normalizedWeights,vertexWeights} from './skin-weights.mjs';
import {materialSamples,meshSkin,trialModel,weightTimes} from './ai-weights-plan.mjs';
import {compareMotion,inspectMotion,motionSummary,rounded} from './ai-weights-motion.mjs';
import {jointReview,planJoint} from './ai-weights-joint.mjs';
import {planOffsets,checkOffsets} from './ai-weights-offsets.mjs';
import {planDeform,checkDeform} from './ai-weights-deform.mjs';
import {planSeam,checkSeam} from './ai-weights-seam.mjs';
import {weightBrush,planWeightLock,strokeGrid} from './ai-weights-pick.mjs';
export {queryWeights} from './ai-weights-query.mjs';

export const weightsHelp={
  usage:'ai 工程 weights 请求查询，ai 工程 do 请求默认试算。按 lock、joint、stroke、seam、deform 顺序。id 可用蒙皮名或唯一 SVG 部件名。',
  query:{id:'sleeve',at:1,pick:[56,48],radius:12,bone:'upper'},
  lock:{weights:{lock:{id:'sleeve',at:1,pick:[56,48],radius:12,bone:'upper',locked:true}}},
  coordinates:'pick 单点为画布坐标，默认 0 秒。查询省略 id 可列出覆盖这个点的网格，支持 cursor 和 limit。查询可改传 material，跨时刻复看同一材料点。lock 或 stroke 给 at 时 path 和半径取该秒的画布坐标。省略 at 的 path 沿用静止材料坐标。locked:false 局部解锁。',
  examples:[{weights:{stroke:{id:'sleeve',bone:'upper',path:[[72,-19],[72,15]],radius:27,weight:1,also:['lining','trim']}}},
    {weights:{seam:{id:'waist',source:'bodice',target:'skirt',priority:.6}}}],
  joint:{weights:{joint:{id:'upper',span:80}}},
  arc:'已有弧弯可用 joint 调整切点距离 span，沿用骨对、固定点和锁。inverse 报同片反算失败，strict 拒绝新增失败时刻。先用 weights 查询材料点的 joint。',
  deform:{weights:{deform:{id:'blue',at:.4,pick:[120,62],move:[3,-2],radius:32,bone:'arm',key:true}}},
  retouch:'在 at 秒按画布位置 pick 或局部 material 选点。move、radius 为画布单位。可省略 bone，默认避开锚点。key:true 改主轴已有修形键并检查相邻插值。key 可填活动片段名，修改会影响所有复用时刻。去掉 key 新增独立增量层，weights.from、to 控制淡入淡出区间，默认前后各一帧。增量层可用 also 叠改同一落点的其他材料。',
  offsets:{
    query:{id:'blue',clip:'SpineClip.ripple',vertices:[3,4],bone:'arm',from:.39,to:.46},
    do:{weights:{offsets:{id:'blue',clip:'SpineClip.ripple',bone:'arm',set:[[.4,3,1,4]]}}},
    usage:'逐骨偏移 Deform。weights 查询 keys 每行 [秒,曲线,依次偏移]，支持 limit、cursor。set 仅改已有键，每行 [秒,顶点,dx,dy] 为材料局部绝对偏移。有 bone 改该骨总值，否则改公共值。有 clip 仅校验独立片段，否则校验主轴。默认保护固定点。'
  },
  stroke:'mode 取 set、add、subtract、smooth、prune。可选 strength、feather、falloff、pressures。保留权重锁，keepPins 默认开。share 是复测采用的改动比例。',
  grid:'刚性件首笔显式给 stroke.grid:[列,行]，仅主件按绘片范围加网并继承权重。also 需已有网格。可同时 lock。若防翻修正推到笔外，按提示的动作时刻复核。已有网格请去掉 grid。',
  seam:'双向胶合（Glue）自动配边。多段可传来源点 seed:[x,y]。priority 主导权、weight 贴合、minimum 松开保留可用常量或两端值。可传 radius、sourceRadius、strength、parameter、maxGap。已有接缝可只填 id 和待修改项。brush:{side,field,path,radius,value} 可局部涂权。',
  check:'weights.from、to 限定区间，fps 默认 30，含关键变化最多 513 时刻。strict:true 拒绝降幅、自动扩大半径和未解决的折叠。'
};

function changed(model,commands,bone){
  let count=0,old=0,next=0;
  const value=(s,i)=>normalizedWeights(vertexWeights(s,i))[bone]??0;
  for(const {value:skin} of commands){
    const before=meshSkin(model,skin.id);
    for(let i=0;i<skin.mesh.vertices.length;i++){
      const a=value(before,i),b=value(skin,i);
      if(Math.abs(a-b)<=1e-12)continue;
      count++;old+=a;next+=b;
    }
  }
  if(!count)throw Error('保形后权重没有改变，请调整笔迹');
  return {count,mean:[rounded(old/count),rounded(next/count)]};
}

function noStroke(raw,share){
  const {id,time,face,cause}=raw.worst;
  const error=Error(id+' 在 '+time+' 秒的面 '+face+' 受'+cause+'限制，原笔翻面 '+raw.folds+'，建议比例 '+rounded(share));
  error.at='weights.stroke';
  error.hint=share?'取消 strict 以使用已回放的保形比例，或缩小笔刷力度':'检查权重锁和极限姿态，缩小范围或换用 smooth';
  return error;
}

// The original rigid drawing had no fold guard. A successful correction on
// its first grid can silently move material well outside this stroke.
function checkGrid(id,before,after){
  const t=before.affected?.get(id)??after?.affected?.get(id);
  if(t!==undefined)throw Object.assign(Error(id+' 在 '+t+' 秒新网格需要防翻调整，无法保证笔迹外原形'),
    {at:'weights.stroke.grid',hint:'请检查原刚性骨混合、父级缩放和笔压'});
}

function planStroke(model,spec,times,strict){
  const {cmd,ids,targets,at}=weightBrush(model,spec,'stroke');
  if(cmd.mode==='smooth')cmd.weight??=.5;
  const trials=strokeTrials(model,cmd,ids,{sample:materialSamples,times:()=>times,targets});
  let result;
  do{result=trials.next();}while(!result.done);
  const {raw,verified,share,recommended}=result.value;
  if(!recommended||strict&&share<1)throw noStroke(raw,share);
  const {commands}=recommended,target=trialModel(model,commands);
  const selected=new Set(commands.map(c=>c.value.id));
  if(spec.grid&&!selected.has(cmd.id))throw Error('本笔没有改变新网格 '+cmd.id+'，请检查位置和权重锁');
  const {before,after}=compareMotion(model,target,selected,times);
  if(spec.grid)checkGrid(cmd.id,before,after);
  if(strict?after.unresolved:after.added){
    const {id,time,face}=after.first??after.worst;
    throw Error(id+' 在 '+time+' 秒的面 '+face+' 仍有折叠或面积不足，请检查周围材料');
  }
  const report={meshes:commands.length,...changed(model,commands,cmd.bone),share:rounded(share),
    raw:{folds:raw.folds,prior:raw.priorFolds,edge:rounded(raw.maxEdge),minimum:rounded(raw.minimum),worst:raw.worst},
    verified:{folds:verified.folds,edge:rounded(verified.maxEdge),minimum:rounded(verified.minimum)},
    before:motionSummary(before),after:motionSummary(after)};
  if(raw.edgeOn)report.edgeOn=raw.edgeOn;
  if(at!==undefined)report.at=at;
  if(spec.grid)report.grid=spec.grid;
  return {report,commands,target};
}

function checkTimes(model,spec,deform){
  const whole=spec.stroke||spec.seam||spec.joint;
  if(!whole&&!deform)return [];
  const hold=Number.isFinite(spec.stroke?.at)?[spec.from??0,spec.stroke.at]:[];
  if(!deform)return weightTimes(model,spec,'weights',{hold});
  const [a,b]=deform.span;
  const from=Math.min(a,spec.from??(whole?0:a)),to=Math.max(b,spec.to??(whole?model.animation.duration:b));
  return weightTimes(model,{from,to,fps:spec.fps},'weights',{hold:[from,...hold,a,deform.at,b]});
}

export function planWeights(model,spec,emit){
  if(spec?.offsets!==undefined)return planOffsets(model,spec,emit);
  fields(spec,['lock','joint','stroke','seam','deform','from','to','fps','strict'],'weights');
  const {strict=false}=spec;
  if(typeof strict!=='boolean'||![spec.lock,spec.joint,spec.stroke,spec.seam,spec.deform].some(v=>v!==undefined))
    throw Error('weights 需要 lock、joint、stroke、seam 或 deform，strict 为布尔值');
  const times=checkTimes(model,spec);
  const grid=spec.stroke?.grid===undefined?null:strokeGrid(model,spec.stroke);
  const initial=grid?.target??model;
  const lock=spec.lock===undefined?null:planWeightLock(initial,spec.lock);
  const joint=spec.joint===undefined?null:planJoint(lock?.target??initial,spec.joint,times,strict);
  const base=joint?.target??lock?.target??initial;
  const stroke=spec.stroke===undefined?null:planStroke(base,spec.stroke,times,strict);
  const brushed=stroke?.target??base;
  const seam=spec.seam===undefined?null:planSeam(brushed,spec.seam,times,strict);
  const sewn=seam&&(joint||spec.deform)?trialModel(brushed,seam.commands):brushed;
  const deform=spec.deform===undefined?null:planDeform(sewn,spec);
  const preview={samples:times.length,...lock&&{lock:lock.report},...joint&&{joint:joint.report},
    stroke:stroke?.report,seam:seam?.report};
  if(deform){
    preview.deform=deform.report;
    preview.final=checkWeights(deform.target,spec,preview);
    preview.samples=preview.final.samples;
  }else if(joint&&(seam||stroke)){
    const skin=meshSkin(sewn,joint.report.id),review=jointReview(skin,joint.report.before.inverse?.windows??[]);
    inspectMotion(sewn,new Set([skin.id]),times,undefined,review.inspect);
    const final=review.summary(strict);
    if(final)preview.final={samples:times.length,...final};
  }
  if(grid&&lock?.commands.some(c=>c.id===grid.command.value.id))emit(grid.command,'weights.stroke.grid');
  for(const command of lock?.commands??[])emit(command,'weights.lock');
  for(const command of joint?.commands??[])emit(command,'weights.joint');
  for(const command of stroke?.commands??[])emit(command,'weights.stroke');
  for(const command of seam?.commands??[])emit(command,'weights.seam');
  for(const command of deform?.commands??[])emit(command,'weights.deform');
  return preview;
}

export function checkWeights(model,spec,preview){
  if(preview?.offsets)return checkOffsets(model,spec,preview.offsets);
  const deform=preview?.deform;
  if(spec.deform&&!deform)throw Error('检查修形需要原始锚点');
  const times=checkTimes(model,spec,deform),selected=new Set();
  if(deform)for(const anchor of [deform,...deform.also??[]])selected.add(anchor.id);
  const joint=spec.joint&&meshSkin(model,spec.joint.id);
  if(joint)selected.add(joint.id);
  if(!times.length)return {samples:0};
  if(spec.stroke){
    for(const id of [spec.stroke.id,...spec.stroke.also??[]])selected.add(meshSkin(model,id).id);
  }
  const rule=spec.seam&&model.rig.sharedEdges?.find(s=>s.id===spec.seam.id);
  if(spec.seam&&!rule)throw Error('后续操作移除了接缝 '+spec.seam.id);
  if(rule){selected.add(rule.source);selected.add(rule.target);}
  const review=joint&&jointReview(joint,preview?.joint?.before?.inverse?.windows??[]);
  const report=inspectMotion(model,selected,times,rule,review?.inspect);
  if(spec.stroke?.grid)checkGrid(meshSkin(model,spec.stroke.id).id,report);
  if(rule)checkSeam(report,spec.seam);
  else if(report.unresolved){
    const {id,time,face}=report.worst;
    const hint=deform?'减小 move、扩大 radius 或调整修形时段':'请检查后续物理';
    throw Object.assign(Error('最终动作中 '+id+' 在 '+time+' 秒的面 '+face+' 有折叠或面积不足，'+hint),
      deform?{at:'weights.deform.move',hint}:{});
  }
  return {samples:times.length,...motionSummary(report,rule),...review?.summary(spec.strict),...deform&&checkDeform(model,deform)};
}
