import {documentSession} from './model.mjs';
import {bakeDeforms} from './deform-bake.mjs';
import {writeSpine,spineMasterName} from './interop-spine.mjs';
import {forwardSteps} from './interop-spine-tracks.mjs';
import {bakeSlots,deformSource} from './interop-asset-spine-slots.mjs';
import {bakeSpineBones} from './interop-asset-spine-bones.mjs';
import {bakeTints} from './interop-asset-spine-tint.mjs';
import {bakeOrders} from './interop-asset-spine-order.mjs';
import {bakeEvents,checkDirectEvents} from './interop-asset-spine-events.mjs';
import {stepClock} from './interop-asset-spine-clock.mjs';
import {bakeIssue} from './interop-asset-bake-plan.mjs';

function checkOptions({bake,main,id,ids}){
  if(main||id!=null||ids!=null)throw bakeIssue('','混合主轴不能同时选 main、id 或 ids','用 animation 命名输出主轴');
  const hint='bake 中 events、slots、orders、bones、deforms 可单独或合用 true。slots、bones、deforms 可分别填相应 ID 数组';
  if(!bake||typeof bake!=='object'||Array.isArray(bake)||!bake.deforms&&!bake.orders&&!bake.slots&&!bake.events&&!bake.bones)
    throw bakeIssue('deforms','需要选择要合入的事件、槽位、绘序、骨或 Deform 修形轨',hint);
  for(const key of ['orders','events'])if(bake[key]!==undefined&&typeof bake[key]!=='boolean')
    throw bakeIssue(key,key+' 请指定 true 或 false',hint);
  for(const key of ['slots','deforms','bones'])if(bake[key]!==undefined&&typeof bake[key]!=='boolean'&&!Array.isArray(bake[key]))
    throw bakeIssue(key,key+' 选项无效',hint);
  if(!bake.deforms&&bake.tolerance!==undefined)
    throw bakeIssue('tolerance','tolerance 仅作用于修形轨','骨轴误差用 boneTolerance，或启用 deforms');
  if(!bake.bones&&bake.boneTolerance!==undefined)
    throw bakeIssue('boneTolerance','boneTolerance 仅作用于骨轨','请启用 bones 或去掉 boneTolerance');
  if(!bake.bones&&!bake.deforms&&bake.fps!==undefined)
    throw bakeIssue('fps','事件、槽位和绘序按实际时刻导出，fps 仅作用于修形与骨轨','请启用 bones、deforms 或去掉 fps');
  if(bake.snapSteps!==undefined&&typeof bake.snapSteps!=='boolean')throw bakeIssue('snapSteps','snapSteps 请指定 true 或 false');
  for(const key of Object.keys(bake))if(!['deforms','orders','slots','events','bones','fps','tolerance','boneTolerance','snapSteps'].includes(key))
    throw bakeIssue(key,'Spine 合入完整主轴，不支持 '+key,'局部时段可用原生 motion-bake 生成可编辑片段');
}

function playback(rows){
  return rows.map(r=>{
    const keys=forwardSteps(r.keys);
    if(keys.some(([t],i)=>i&&Math.fround(t)<=Math.fround(keys[i-1][0])))
      throw bakeIssue('tolerance',r.target+' 的修形帧在单精度时钟重合','调整 tolerance 或在原生片段中编辑');
    return {...r,keys,timePrecision:'float32'};
  });
}

function remaining(model,selected,consumed,events){
  const losses=[],a=model.animation;
  const clips=new Map((a.clips??[]).map(c=>[c.id,c]));
  function check(source,active,slider){
    const clip=clips.get(source.clip),name=(slider?'滑块 ':'层 ')+source.id+' / '+source.clip;
    if(!active){losses.push(name+' 未启用或权重为零，仅保留源片段');return;}
    const skip=what=>losses.push(name+' 的'+what+' 未合入主轴');
    for(const id of Object.keys(clip.tracks))if(!consumed.has(id))skip((slider?'独立参数轨 ':'参数 ')+id);
    for(const r of clip.propertyTracks??[])if(!selected(r))skip(r.kind+' '+r.target+' / '+r.channel);
    for(const m of clip.materials??[])skip('材质 '+m.id);
    if(clip.events?.length&&(slider||!events)){
      if(slider)losses.push(name+' 按值选时，不触发原片段的 '+clip.events.length+' 个事件');
      else skip('事件 '+clip.events.length+' 条');
    }
    if(clip.performance)skip('表演 '+clip.performance.kind);
    if(clip.mix?.effects&&Object.keys(clip.mix.effects).length)skip('模型效果');
  }
  for(const l of a.layers??[])check(l,l.enabled&&l.weight,false);
  for(const s of model.rig.sliders??[])check(s,s.mix!==0,true);
  return losses;
}

// Only replace requested tracks in the transient export view. The source
// clips and all other master keys stay editable.
export function exportMixedSpine(model,options){
  checkOptions(options);
  const {bake}=options;
  if(bake.orders||bake.slots||bake.events||bake.bones)documentSession({...model});
  const events=bake.events?bakeEvents(model,bake):null;
  const clock=bake.snapSteps||bake.orders||bake.slots||events||bake.bones?stepClock(model,events):null;
  const order=bake.orders?bakeOrders(model,bake,clock):null;
  const slots=bake.slots?bakeSlots(model,bake,clock):null;
  const tints=slots?.tints.length?bakeTints(model,slots.tints,bake,clock):null;
  const name=spineMasterName(model,options);
  const bones=bake.bones?bakeSpineBones(model,options,clock,slots,name):null;
  const {propertyTracks,report}=bake.deforms?
    bakeDeforms(deformSource(model,slots),bake,{playback,clock:bake.snapSteps?clock:null}):
    {propertyTracks:[],report:{from:0,to:model.animation.duration}};
  if(bake.deforms&&(slots||order||events||bones))Object.assign(report,clock.verify(playback(propertyTracks),report.tolerance));
  const targets=new Set(propertyTracks.map(r=>r.target));
  if(order)propertyTracks.push(order.row);
  if(slots)propertyTracks.push(...slots.rows);
  if(tints)propertyTracks.push(...tints.rows);
  if(bones)propertyTracks.push(...bones.rows);
  const selected=r=>bones?.selected(r)||r.kind==='deform'&&targets.has(r.target)||r.kind==='order'&&order?.row.target===r.target||
    r.kind==='slot'&&slots?.targets.has(r.target)||r.kind==='tint'&&tints?.targets.has(r.target);
  const keep=(model.animation.propertyTracks??[]).filter(r=>!selected(r));
  if(events)checkDirectEvents(model,events.changes,keep,slots?.targets);
  const animation={...model.animation,layers:[],propertyTracks:[...keep,...propertyTracks],...events&&{events:events.events}};
  const result=writeSpine({...model,animation},options,{deforms:targets,slots:slots?.rows,bones});
  const consumed=new Set([...slots?.parameters??[],...bones?.parameters??[]]);
  result.report.losses.unshift(...(events?.losses??[]),...remaining(model,selected,consumed,events));
  if(report.snapped||report.rawMaxError>report.tolerance)
    result.report.losses.unshift('按单精度对齐切换时钟，最大取样偏移 '+report.maxShift+' 秒，原时钟修形误差 '+report.rawMaxError);
  if(order?.report.orderSnapped)result.report.losses.unshift('单精度时钟延迟 '+order.report.orderSnapped+
    ' 次绘序切换，最大偏移 '+order.report.orderMaxShift+' 秒');
  if(slots?.report.slotSnapped)result.report.losses.unshift('单精度时钟对齐 '+slots.report.slotSnapped+
    ' 次附件切换，其中提前 '+slots.report.slotEarlier+' 次，最大偏移 '+slots.report.slotMaxShift+' 秒，槽位 '+slots.report.slotWorst);
  tints?.check(result.data,name,result.report.losses);
  bones?.check?.(result.data,result.report.losses);
  result.report.bake={...report,...bake.deforms&&{unit:'local'},...order?.report,...slots?.report,...tints?.report,...events?.report,...bones?.report,clock:'float32'};
  return result;
}
