import {outlineLosses} from './interop-outline-losses.mjs';
import {applyModelEffect,channelEffect} from './motion-channel-mix.mjs';
import {composeEffect,independentEffects} from './cubism-effects.mjs';
import {writeCurve} from './cubism-curves.mjs';
import {poseExport} from './cubism-pose-motion.mjs';
import {sampleTrack} from './value-curve.mjs';
import {parameterTrack} from './parameter-cycle.mjs';

export function eventText(e,losses,prefix=''){
  const text=typeof e.payload?.value==='string';
  if(losses&&e.payload!=null&&(!text||Object.keys(e.payload).length>1||e.payload.value!==e.name))
    losses.push(prefix+e.id+' 事件只保留时间和文本');
  return text?e.payload.value:e.name;
}

function directTimeline({animation,rig},losses){
  const {duration,tracks,events,propertyTracks,materials,layers=[],loop=true}=animation;
  for(const layer of layers)if(layer.enabled!==false&&layer.weight!==0)
    losses.push(layer.id+' 混合层未合入主轴直轨');
  if(rig.pendulums?.length||rig.physics?.length)losses.push('主轴直轨未烘焙物理响应');
  if(rig.parameterDrivers?.length||rig.sliders?.length)losses.push('主轴直轨未烘焙参数联动或滑块');
  for(const e of events??[])eventText(e,losses);
  return {id:'main',duration,tracks,events,propertyTracks,materials,loop};
}

function selectionError(message,hint='用 asset 工程 clips 查询片段，导出主轴直轨可用 main:true'){
  return Object.assign(Error(message),{at:'asset.options.id',hint});
}

function clipFor(model,format,options,losses){
  if(options.main!==undefined&&typeof options.main!=='boolean')
    throw Object.assign(Error('main 必须为布尔值'),{at:'asset.options.main',hint:'导出主轴直轨用 main:true'});
  if(options.main){
    if(options.id!=null)throw selectionError('不能同时指定主轴和片段','去掉 id 导出主轴直轨，或去掉 main 导出指定片段');
    return directTimeline(model,losses);
  }
  const clips=model.animation.clips??[];
  if(options.id!=null){
    const clip=clips.find(c=>c.id===options.id);
    if(!clip)throw selectionError('没有此片段 '+options.id);
    return clip;
  }
  const matching=clips.filter(c=>c.mix?.source===format);
  if(matching.length===1)return matching[0];
  if(matching.length>1)throw selectionError('有多个同类片段，请在映射选项中指定 id');
  if(clips.length===1)return clips[0];
  throw selectionError('请在映射选项中指定要导出的片段 id');
}

const operations={override:'Overwrite',add:'Add',multiply:'Multiply'};
function original(rule,v){
  if(rule.mode==='multiply')return v;
  return (v-(rule.mode==='add'?0:rule.origin))/rule.gain;
}
function fades(rule){
  return {...(rule.fadeIn!=null?{FadeInTime:rule.fadeIn}:{}),...(rule.fadeOut!=null?{FadeOutTime:rule.fadeOut}:{})};
}
function shortTurn(parameter,keys){
  const range=parameter.max-parameter.min;
  return keys.some(([,v],i)=>{
    if(!i)return false;
    const [,prev,ease]=keys[i-1],span=Math.abs(v-prev);
    return ease!=='step'&&ease!=='inverseStep'&&span>range/2&&span<range;
  });
}

function expressionRow(rule,keys,options,{effect,amount,parameter,partner,losses}){
  const time=options.time??0;
  if(!Number.isFinite(time)||time<0)throw Error('表情取样时刻无效');
  // Mirror applyParameterLayer and mixedChannel. An additive offset, a
  // multiplier and the paired eye are sampled in their own scalar space.
  let value=!partner&&rule.mode==='override'?
    parameterTrack(parameter,keys,time,'smooth',parameter.timePrecision):sampleTrack(keys,time);
  if(effect)value=applyModelEffect(rule,value,effect,sampleTrack(amount,time));
  if(rule.mode==='override'&&(value<parameter.min||value>parameter.max)){
    losses.push(rule.id+' 表情值越出参数范围，已限幅');
    value=Math.max(parameter.min,Math.min(parameter.max,value));
  }
  return {Id:rule.id,Value:original(rule,value),Blend:operations[rule.mode]};
}

export function writeCubismMotion(model,format,options={},archive,selected){
  const losses=[],clip=selected??clipFor(model,format,options,losses),expression=format==='cubism-exp3';
  if(!archive&&model.rig.outlines?.length)losses.push(...outlineLosses(model,Object.keys(clip.tracks)));
  const {mix}=clip,rows=[],seen=new Set(),composed=[];
  const separate=independentEffects(clip,options.splitEffects===true);
  if(expression&&options.time>clip.duration)losses.push('表情取样超过 '+clip.duration+' 秒，已取末帧');
  const meta={FadeInTime:mix?.fadeIn??0,FadeOutTime:mix?.fadeOut??0};
  const timeKeys=Object.create(null),channels=archive?{...mix?.channels}:null;
  let segments=0,points=0,expressionKeys=0;
  function add(rule,keys,parameter,effect,partner=false){
    if(!expression&&rule.fromEffect&&!separate.has(rule.fromEffect))return;
    if(typeof rule.id!=='string'||!rule.id.trim())throw Object.assign(Error('导出映射需要外部参数 ID 字符串'),
      {at:'asset.options.map',hint:'以工程参数名为键，例如 {"map":{"yaw":"ParamAngleX"}}'});
    if(seen.has(rule.id))throw Object.assign(Error('重复导出参数 '+rule.id),
      {at:'asset.options.map',hint:'为每条曲线指定唯一外部 ID'});
    seen.add(rule.id);
    if(expression){
      const amount=mix?.effects?.[effect];
      if(archive&&mix&&!effect&&(keys.length>1||keys[0][0]!==0||keys[0].length>2)){
        // A standard exp3 row stays a snapshot. Save authored times and handles
        // in the Studio manifest, in the same external units as its Value.
        timeKeys[rule.id]=keys.map(([t,v,...curve])=>[t,original(rule,v),...curve]);
        if(timeKeys[rule.id].some(k=>!Number.isFinite(k[1])))throw Error(rule.id+' 表情时间键换算溢出');
        expressionKeys+=keys.length;
      }else if(keys.length>1||amount?.length>1)losses.push(rule.id+' 表情只保留一个时间点');
      if(rule.fadeIn!=null||rule.fadeOut!=null)losses.push(rule.id+' 表情只支持片段整体淡变');
      rows.push(expressionRow(rule,keys,options,{effect,amount,parameter,partner,losses}));return;
    }
    if(rule.mode!=='override'){losses.push(rule.id+' 的乘加表情需要使用 exp3 或先烘焙');return;}
    if(effect&&separate.has(effect)){
      keys=composeEffect(keys,rule,effect,mix.effects[effect],parameter,losses);
      composed.push({id:rule.id,effect,keys:keys.length});
    }
    const curve=writeCurve(keys,v=>original(rule,v));
    const row={Target:rule.target??'Parameter',Id:rule.id,Segments:curve.segments,...fades(rule)};
    rows.push(row);segments+=keys.length-1;points+=curve.points;
  }
  const pose=poseExport(model.rig,clip,losses);
  const rules=model.interop?.['cubism-cdi3']?.ClipRules?.[clip.id];
  for(const [id,keys] of Object.entries(clip.tracks)){
    if(!expression&&pose.steps.get(id)===null)continue;
    const part=pose.ids.get(id);
    const parameter=model.rig.parameters[id];
    const key=archive?parameter.channel??id:id,external=options.map?.[id];
    const saved=rules&&Object.hasOwn(rules,key)?rules[key]:null;
    const restored=archive&&!part&&external==null?saved??archive.get(key):null;
    const rule=mix?.channels[id]??restored??{mode:'override',id:external??part??key,gain:1,origin:0,target:part?'PartOpacity':'Parameter'};
    if(channels&&!part&&(restored||external!=null))channels[id]=rule;
    if(!expression&&parameter.repeat&&rule.mode==='override'&&(options.main||!archive&&shortTurn(parameter,keys)))
      losses.push(id+' 仅导出关键值，跨边界的循环插值需目标参数同周期，建议保留原生工程或迁移包');
    add(rule,expression?keys:pose.steps.get(id)??keys,parameter,channelEffect(mix,rule));
    if(rule.partner)add(rule.partner,rule.partner.keys,parameter,channelEffect(mix,rule,rule.partner),true);
  }
  for(const [id,keys] of Object.entries(mix?.effects??{})){
    if(!separate.has(id)&&!expression)add({mode:'override',id,target:'Model',gain:1,origin:0},keys);
  }
  const user=(clip.events??[]).map(e=>({Time:e.time,Value:eventText(e,!mix&&!options.main?losses:null)}));
  if(clip.propertyTracks?.length||clip.materials?.length)losses.push('直接属性和材质轨未转换为 Cubism 参数');
  if(expression&&user.length)losses.push('表情不包含事件');
  if(!rows.length&&(expression||!user.length))throw Object.assign(Error('没有可导出曲线。'+losses.join('、')),{losses});
  const report={id:clip.id,tracks:rows.length,losses};
  if(!expression&&separate.size)report.independentEffects=[...separate];
  if(composed.length)report.composed=composed;
  if(expressionKeys)report.expressionKeys=expressionKeys;
  if(expression)return {data:{Type:'Live2D Expression',...meta,Parameters:rows},report,...channels&&{channels},...expressionKeys>0&&{timeKeys}};
  const rank={Model:0,Parameter:1,PartOpacity:2};
  rows.sort((a,b)=>rank[a.Target]-rank[b.Target]);
  const bytes=user.reduce((n,v)=>n+new TextEncoder().encode(v.Value).length,0);
  const Meta={Duration:clip.duration,Fps:mix?.fps??30,Loop:options.main?clip.loop:mix?.loop??false,AreBeziersRestricted:false,
    ...meta,CurveCount:rows.length,TotalSegmentCount:segments,TotalPointCount:points,
    UserDataCount:user.length,TotalUserDataSize:bytes};
  return {data:{Version:3,Meta,Curves:rows,UserData:user},report,...channels&&{channels}};
}
