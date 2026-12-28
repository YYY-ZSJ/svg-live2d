import {fields} from './ai-cues.mjs';
import {documentSession} from './model.mjs';
import {importLibrary} from './binding-template.mjs';
import {templateMeasure,transferSource} from './ai-transfer-source.mjs';
import {inspectMappings,transferSpec} from './ai-transfer-map.mjs';
import {weightTimes} from './ai-weights-plan.mjs';
import {inspectMotion,motionSummary,rounded} from './ai-weights-motion.mjs';
import {maxGlueResidual} from './glue-junctions.mjs';

export const transferHelp={
  usage:'ai 新工程 do 请求，默认试算。from 为旧工程或绑定库 JSON，省略时取当前工程。命令行相对请求文件，编辑页可嵌入对象。',
  example:{transfer:{from:'old.json',parts:{sleeve:'coat'},motion:'main',bones:{upper:'armA',lower:'armB'},mirror:true,rebind:true,play:true}},
  scope:'parts 按原 SVG 名映射，自动选蒙皮与关键形。motion 选主轴直接键 main、片段名或列表。指定 parts 时仅选相关轨道。whole:true 连同其他通道及事件。模板按已选内容导入。',
  seams:'迁移接缝需同时选择两侧蒙皮，按各自材料比例保留半径和笔迹。非等比或拓扑冲突先试算。seams 是迁入数，keptSeams 是沿用目标的手修数。',
  alignSeams:'换稿后接缝截点不齐，用 transfer.alignSeams:true 沿重合外边同步补点，插值贴合与两侧主导权。aligned 返回补点数、补点网格数和总配对数。allowPartial 也不会跳过所选接缝的错误。',
  map:'可指定 bones、parameters、constraints、slots、orders、attachments、physics。复用同名控制，create:true 才新建所需骨和参数。默认保留目标权重。rebind:true 迁到现有拓扑，保留锁。',
  check:'缺失默认拒绝。allowPartial:true 可接受可跳过项。play:true 把单个新片段挂层，可改用含 start、end、rate 的对象。check 可限定 from、to、fps。'
};

function layerCommand(clipIds,play,model){
  if(play===undefined||play===false)return;
  const spec=play===true?{}:play;
  fields(spec,['id','clip','start','end','rate','offset','loop','mode','weight','fadeIn','fadeOut','drivePendulums'],'transfer.play');
  const clip=spec.clip??(clipIds.length===1?clipIds[0]:null);
  if(!clip||!clipIds.includes(clip))throw Error('play 需要唯一新片段，多个时请填 play.clip 指定新片段名');
  const id=spec.id??'take-'+clip;
  if(model.animation.layers?.some(l=>l.id===id))throw Error('目标已有图层 '+id+'，请指定其他 play.id');
  return {op:'motion-layer',...spec,id,clip};
}

function seamCheck(ids){
  return (_,time,frame)=>{
    for(const id of ids){
      const edge=frame.sharedEdges?.[id];
      if(!edge)throw Error('后续操作移除了接缝 '+id);
      const issue=edge.junctionIssue,residual=Math.max(edge.residualErrorPx??0,issue?.error??0);
      if(residual<=maxGlueResidual)continue;
      const station=issue?' 截点 '+issue.station:'';
      throw Object.assign(Error('接缝 '+(issue?.id??id)+station+' 在 '+time+' 秒贴合残差 '+rounded(residual)),{
        at:'transfer.check',hint:'检查交汇处是否还有扣紧的其他接缝或冲突的固定端'
      });
    }
  };
}

function checkPlan(model,tpl,spec,seamIds){
  const parts=new Set([...tpl.forms,...tpl.outlines??[],...tpl.skins??[]].map(s=>spec.parts[s.target]??s.target));
  const all=spec.whole||!Object.keys(spec.parts).length||!parts.size;
  const selected=new Set(model.rig.skins?.filter(s=>s.mesh&&(all||parts.has(s.target))).map(s=>s.id));
  if(!selected.size)return;
  const times=weightTimes(model,spec.check??{},'transfer.check');
  const motion=inspectMotion(model,selected,times,undefined,seamIds.length?seamCheck(seamIds):undefined);
  if(motion.unresolved){
    const {time,id,face}=motion.worst;
    const error=Error(id+' 在 '+time+' 秒的面 '+face+' 折叠或面积不足，累计 '+motion.unresolved+' 次');
    error.at='transfer.check';error.hint='检查骨映射、局部 bounds、镜像轴和目标网格。必要时保留目标原有权重';
    throw error;
  }
  return {meshes:selected.size,samples:times.length,...motionSummary(motion)};
}

function bindingRows(surfaces,source,target,original,commands){
  const changed=new Set(commands.filter(c=>c.op==='skin.set').map(c=>c.value.id));
  return surfaces.slice(0,4).map(({id,source:name,outside,distance})=>{
    const prior=original.rig.skins?.some(s=>s.id===id);
    const a=source.skins.find(s=>s.id===name),b=target.rig.skins.find(s=>s.id===id);
    return {from:a.target,to:b.target,mode:changed.has(id)?prior?'rebind':'new':'keep',
      points:a.mesh&&b.mesh?[a.mesh.vertices.length,b.mesh.vertices.length]:undefined,
      ...(outside?{outside,distance:rounded(distance)}:{})};
  });
}

function checkSkips(skipped,spec){
  if(spec.allowPartial||!skipped.length)return;
  const error=Error('有 '+skipped.length+' 项无法迁移。'+skipped[0].slice(0,150));
  error.at='transfer';error.hint='请先修正目标映射、网格或同名片段。接受局部结果时显式设置 allowPartial:true';
  if(skipped[0].startsWith('接缝 ')&&/相邻的外边|对应截点/.test(skipped[0]))
    error.hint='外边仍然重合时，加 transfer.alignSeams:true 同步补点并保留接缝';
  throw error;
}

export function planTransfer(model,input,emit,registerCheck){
  const spec=transferSpec(input),{template,omitted}=transferSource(model,spec);
  if(spec.alignSeams&&!template.sharedEdges?.length)throw Object.assign(Error('所选范围没有完整接缝'),{
    at:'transfer.alignSeams',hint:'请在 parts 同时选择原接缝两侧的绘片'
  });
  const session=documentSession({...model});
  const {items,issues}=inspectMappings(session,template,spec);
  const library=spec.create?template:{...template,selectedBones:[]};
  const options={...spec,createParameters:spec.create,replaceBindings:spec.rebind};
  const {command,skipped,surfaces=[],keptSeams,alignment}=importLibrary(model,session.index,library,templateMeasure(session,spec.bounds),options);
  checkSkips(skipped,spec);
  const {commands}=command;
  if(!commands.length&&skipped.length)throw Error('没有可迁移的匹配项。'+skipped[0].slice(0,150));
  if(!commands.length)throw Error('没有匹配的改动。目标已绑定时请检查 rebind 或 motion');
  const clips=commands.filter(c=>c.op==='motion-clip').map(c=>c.id);
  const outlines=commands.filter(c=>c.op==='outline.set').map(c=>c.value.id);
  const layer=layerCommand(clips,spec.play,model);
  if(layer)commands.push(layer);
  const target=session.preview(command).model;
  function verify(final){
    if(surfaces.some(s=>!final.rig.skins?.some(item=>item.id===s.id)))throw Error('后续操作移除了迁移的蒙皮');
    if(outlines.some(id=>!final.rig.outlines?.some(f=>f.id===id)))throw Error('后续操作移除了迁移的轮廓键');
    if(clips.some(id=>!final.animation.clips?.some(c=>c.id===id)))throw Error('后续操作移除了迁移动作');
    if(layer&&!final.animation.layers?.some(l=>l.id===layer.id&&l.clip===layer.clip))throw Error('后续操作移除了迁移图层');
    return checkPlan(final,template,spec,alignment?.ids??[]);
  }
  const check=registerCheck?undefined:verify(target);
  registerCheck?.(verify);
  const bindings=bindingRows(surfaces,template,target,model,commands);
  const count=op=>commands.filter(c=>c.op===op).length;
  const notes=[...issues,...skipped];
  const seams=count('seam.set');
  const result={items,mirror:!!spec.mirror,skins:surfaces.length,bindings,forms:count('form.set'),
    ...outlines.length&&{outlines:outlines.length},
    ...seams&&{seams},...keptSeams&&{keptSeams},...alignment&&{aligned:alignment.summary},
    newBones:count('skeleton.set'),newParameters:count('param.set'),clips:clips.length,ids:clips.slice(0,4),
    layer:layer?.id,omitted,skipped:skipped.length,check};
  if(clips.length&&!layer)result.storedOnly=true;
  if(notes.length)result.first=notes.slice(0,3).map(n=>n.slice(0,125));
  for(const c of commands)emit(c,'transfer.'+c.op);
  return result;
}
