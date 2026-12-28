import {drawingSamples,drawingTracks} from './ai-contact-drawing.mjs';
import {pinInterval,traceContactSamples} from './contact-trace.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {rounded} from './ai-weights-motion.mjs';
import {trialModel} from './ai-weights-plan.mjs';
import {contactError,contactSpec,contactTicks} from './ai-contact-spec.mjs';

export const contactHelp={
  usage:'ai 工程 contact 请求 查询。ai 工程 do {"contact":请求} 试算，--out 另存。原动作和 IK 不改写，新增接触约束与主轴权重键。',
  recheck:'用 contact {"pin":"pin-1"} 直接复查保存的约束和动态目标。混合层或多段接管时补充 from、to。',
  examples:[{bone:'front',pick:[162,252],move:'hip',from:.375,to:.875,fps:24,fadeFrames:3},
    {attachment:'palm',target:'socket',move:'arm',from:.75,to:3.25,fps:24,fadeFrames:6}],
  drawing:{use:'跟随绘片。用本机 CLI 的 contact 测量，do 传同一请求写入可编辑的接触权重和目标键。每次重画后重新测量。',example:{bone:'paper',point:[0,0],drawing:'stud',target:[355,65],from:6.667,to:8.8,fps:60,maxError:.12},
    space:'target 是绘片局部点，space:"svg" 可用静止原画坐标。目标沿当次动画采样，改稿后用同一请求复验。'},
  point:'可给 from 时刻的画布 pick:[x,y]、骨内 point:[x,y] 或点附件 attachment。只写 bone 时取骨尖。target 为挂点名或世界坐标，给定 reference 骨时为其局部坐标。省略 target 时固定选区首帧的位置。',
  edit:'move 平移接触骨或其父骨及整棵子树，默认接触骨。axis 取世界 x、y 或 xy。from、to 为秒，fps 默认 30，fadeFrames 默认 0，非零会向两端各扩展这些帧。误差和滑动路程用画布单位，maxError 默认 0.000001。'
};

const shortPoint=p=>p.map(rounded);
const safetyMargin=1e-6;

function protectHeld(prior,current,time){
  for(const [id,before] of Object.entries(prior.contacts??{})){
    if(before.weight<1)continue;
    const after=current.contacts?.[id];
    if(!after||after.weight<1||after.error>before.error+safetyMargin)
      throw contactError('move',id+' 原有固定在 '+time+' 秒受影响','请换用不影响该点的移动骨，或缩短选区和过渡');
  }
}

function checkSlot({slots,time},field,when){
  if(when&&slots[when.slot]!==when.choice)
    throw contactError(field,'插槽 '+when.slot+' 在 '+time+' 秒未使用 '+when.choice,
      '请缩短 from、to 或 fadeFrames，确保握持期间没有卸装该挂点');
}

function* contactSamples(model,opts,times,original,requiredPin=opts.pin,drawings){
  const {bone,from,to,reference}=opts;
  const ticks=times.map(time=>({time})),scope={bones:[bone],slots:opts.slots};
  const prior=original?.rig.constraints?.some(c=>c.type==='pin')?evaluateFrames(original,ticks,scope):null;
  for(const frame of evaluateFrames(model,ticks,scope)){
    const {time,skeleton:s}=frame;
    if(prior)protectHeld(prior.next().value.skeleton,s,time);
    const support=time>=from&&time<=to;
    if(!support&&(time===times[0]||time===times.at(-1)))continue;
    if(frame.slots){
      checkSlot(frame,'attachment',opts.sourceWhen);
      checkSlot(frame,'target',opts.targetWhen);
    }
    if(!support)continue;
    for(const id of [bone,reference])if(id&&!s.activeBones.has(id))
      throw contactError(id===bone?'bone':'reference',id+' 在 '+time+' 秒未启用','请把接触范围限制在骨启用的区间');
    const pin=requiredPin&&s.contacts?.[requiredPin];
    if(requiredPin&&pin?.weight!==1)
      throw contactError('from',requiredPin+' 在 '+time+' 秒未完全接管','请检查 mix 键，或缩短 from、to 到完全接触的区间');
    const measured=drawings?.get(time);
    if(measured)yield {...frame,contactPoint:measured.a,contactTarget:measured.b};
    else yield opts.pin?{...frame,contactTarget:pin.target}:frame;
  }
}

function summary({peak,length,rms,frames}){
  return {samples:frames.length,peak:rounded(peak.error),time:peak.time,
    worst:shortPoint(peak.point),goal:shortPoint(peak.anchor),rms:rounded(rms),path:rounded(length)};
}

function measure(model,options,read){
  const {bone,point,reference,axis,from,to}=options;
  const ticks=contactTicks(model,options);
  const drawings=drawingSamples(model,options,ticks,read);
  const before=traceContactSamples(options,contactSamples(model,options,ticks,undefined,options.pin,drawings));
  if(drawings)before.target=before.frames[0].anchor;
  const description={bone,point:point.slice(),axis,target:before.target.slice(),space:reference?'bone:'+reference:'world',range:[from,to]};
  if(drawings)description.drawing=options.drawing;
  return {description,before,affected:[ticks[0],ticks.at(-1)],drawings};
}

export function queryContact(model,input,read){
  const options=contactSpec(model,input,false);
  const {description,before}=measure(model,options,read);
  if(options.pin){
    const {target:restTarget,...rest}=description;
    return {pin:options.pin,move:options.move,...rest,restTarget,...summary(before)};
  }
  return {...description,...summary(before)};
}

function confirm(model,original,options,id,read,prior){
  const match=model.rig.constraints?.find(c=>c.id===id);
  if(match?.type!=='pin'||!model.animation.propertyTracks?.some(t=>t.id===id&&t.target===id))
    throw contactError('move','未保留接触约束及其权重键 '+id);
  const ticks=contactTicks(model,options);
  const drawings=drawingSamples(model,options,ticks,read,prior);
  const after=traceContactSamples(options,contactSamples(model,options,ticks,original,id,drawings));
  if(after.peak.error>options.maxError)
    throw contactError('move',id+' 在 '+after.peak.time+' 秒仍偏离 '+rounded(after.peak.error)+' 个画布单位',
      '检查后续约束、最终姿态烘焙或参考骨，必要时切分时段');
  return summary(after);
}

export function planContact(model,input,emit,registerCheck,read){
  const options=contactSpec(model,input,true);
  const {description,before,affected,drawings}=measure(model,options,read);
  if(before.peak.error<=options.maxError)
    throw contactError('maxError','当前峰差 '+rounded(before.peak.error)+' 已在容差内','无需重复固定。可用 contact 复查更密的采样');
  const {commands}=pinInterval(model,options,before.target);
  const id=commands[0].value.id,move=options.move;
  if(drawings){
    const tracks=drawingTracks(model,id,before.frames,options);
    commands.push(...tracks);
    description.keys=tracks.reduce((sum,t)=>sum+t.value.keys.length,0);
  }
  const verify=final=>confirm(final,model,{...options,target:before.target},id,read,drawings);
  const after=registerCheck?undefined:verify(trialModel(model,commands));
  registerCheck?.(verify);
  for(const cmd of commands)emit(cmd,'contact.'+cmd.op);
  return {id,move,...description,affected,before:summary(before),after};
}
