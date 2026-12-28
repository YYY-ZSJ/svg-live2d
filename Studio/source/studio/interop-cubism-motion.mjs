import {parameterTrack} from './parameter-cycle.mjs';
import {clockTime,curveValid} from './value-curve.mjs';
import {readCurve,retouchExpression} from './cubism-curves.mjs';
import {mapParameter} from './cubism-parameters.mjs';
import {channelEffect} from './motion-channel-mix.mjs';
import {poseMap,applyPoseTracks} from './cubism-pose-motion.mjs';

const operations={Add:'add',Multiply:'multiply',Overwrite:'override'};
const groupIds={EyeBlink:['ParamEyeLOpen','ParamEyeROpen'],LipSync:['ParamMouthOpenY']};
function setting(v,fallback){
  if(v==null)return fallback;
  if(!Number.isFinite(v))throw Error('需要数值淡变时间');
  return v<0?fallback:v;
}

function eventKeys(data,duration,losses){
  const events=[];
  for(const [i,item] of (data.UserData??[]).entries()){
    if(!Number.isFinite(item.Time)||item.Time<0||item.Time>duration||typeof item.Value!=='string'){
      losses.push('UserData 第 '+(i+1)+' 条缺少时间或文本');continue;
    }
    events.push({id:'cubism-'+i,name:item.Value.trim()||'UserData',time:item.Time,payload:{value:item.Value}});
  }
  return events.sort((a,b)=>a.time-b.time);
}

function checkedKeys(keys,duration){
  if(!Array.isArray(keys)||!keys.length)throw Error('表情时间键应为非空数组');
  let last=-1;
  for(const key of keys){
    if(!Array.isArray(key)||key.length<2||key.length>3||!Number.isFinite(key[1])||!curveValid(key[2]))
      throw Error('表情时间键的值或插值无效');
    const t=key[0];
    if(!Number.isFinite(t)||t<0||t>duration||t<=last)
      throw Error('表情时间键须按时间递增，且在 0 至 '+duration+' 秒内');
    last=t;
  }
  return keys;
}

function mappedKeys(keys,{name,p,gain,origin},mode,duration){
  const converted=keys.map(([t,y,...curve])=>[t,mode==='multiply'?y:y*gain+(mode==='add'?0:origin),...curve]);
  if(converted.some(([t,y])=>t<0||t>duration||!Number.isFinite(y)||mode==='override'&&(y<p.min-1e-8||y>p.max+1e-8)))
    throw Error('时间或取值超过本工程范围，请检查 source 和 range');
  if(mode==='override')for(const k of converted)k[1]=Math.min(p.max,Math.max(p.min,k[1]));
  if(p.timePrecision)for(let i=1;i<converted.length;i++){
    const before=converted[i-1][0],after=converted[i][0];
    if(clockTime(after,p.timePrecision)<=clockTime(before,p.timePrecision))
      throw Error('目标 '+name+' 的 '+p.timePrecision+' 时间须递增，'+before+' 与 '+after+' 秒重合，请拉开两键或改绑双精度参数');
  }
  return converted;
}

function expressionKeys(row,{duration,timeKeys,snapshot,losses},convert,parameter){
  const keys=checkedKeys(timeKeys.get(row.Id),duration);
  if(snapshot===undefined)return convert(keys);
  const {Time:t,Parameters:rows}=snapshot??{};
  const prior=rows&&Object.hasOwn(rows,row.Id)?rows[row.Id]:null;
  if(!Number.isFinite(t)||t<0||!Number.isFinite(prior?.Value)||!Object.hasOwn(operations,prior.Blend)){
    losses.push(row.Id+' 表情快照记录无效，沿用时间键，请复核外部值');
    return convert(keys);
  }
  if(prior.Blend!==row.Blend){
    losses.push(row.Id+' 混合方式由 '+prior.Blend+' 改为 '+row.Blend+'，采用新静态值，原时间键仍在源包');
    return convert([[0,row.Value]]);
  }
  if(prior.Value===row.Value)return convert(keys);
  const where=row.Id+' 外部值在 '+t+' 秒';
  try{
    const precision=parameter?.timePrecision;
    const authored=precision&&clockTime(t,precision)===t?keys.find(k=>clockTime(k[0],precision)===t):null;
    const at=authored?.[0]??t;
    const revised=checkedKeys(retouchExpression(keys,at,row.Value),duration),result=convert(revised);
    if(precision&&clockTime(t,precision)!==t){
      const actual=parameterTrack(parameter,result,t,'smooth',precision),expected=convert([[t,row.Value]])[0][1];
      // Allow one float32 epsilon of arithmetic noise, never a step on the wrong side.
      if(Math.abs(actual-expected)>Math.max(1,Math.abs(expected))*2**-23)
        throw Error(precision+' 回读 '+actual+' 与目标 '+expected+' 不符，请改在 '+clockTime(t,precision)+' 秒取样');
    }
    const replace=keys.some(k=>k[0]===at),extra=revised.length-keys.length-(replace?0:1);
    const detail=extra?'，另加 '+extra+' 个键保留弧度':'';
    losses.push(where+(replace?'更新一键':'插入新键')+detail+'，请复核相邻区间');
    return result;
  }catch(error){
    losses.push(where+'无法合入，'+error.message+'，保留原时间键');
    return convert(keys);
  }
}

function accept(row,keys,context,linked=false){
  const {tracks,mix,options,parameters,duration}=context;
  const target=mapParameter(parameters,row.Id,row.Target==='PartOpacity'?context.partOptions:options);
  if(!target)return;
  const {name,p,gain,origin}=target;
  const mode=Object.hasOwn(operations,row.Blend)?operations[row.Blend]:null;
  if(!mode)throw Error('未知混合方式 '+row.Blend);
  const convert=source=>mappedKeys(source,target,mode,duration);
  const prior=mix.channels[name],parameter=mode==='override'&&!prior?p:null;
  const converted=context.timeKeys?.has(row.Id)?expressionKeys(row,context,convert,parameter):convert(keys);
  const rule={id:row.Id,target:row.Target??'Parameter',mode,origin,gain};
  for(const [field,value] of [['fadeIn',row.FadeInTime],['fadeOut',row.FadeOutTime]]){
    const d=setting(value);if(d!==undefined)rule[field]=d;
  }
  if(linked)rule.fromEffect=linked;
  if(prior){
    const eyes=groupIds.EyeBlink;
    if((p.channel??name)!=='blink'||!eyes.includes(prior.id)||!eyes.includes(rule.id)||rule.id===prior.id||prior.partner||mode!==prior.mode)
      throw Error('映射与另一条曲线冲突 '+name);
    prior.partner={...rule,keys:converted};return;
  }
  tracks[name]=converted;mix.channels[name]=rule;
}

function modelEffects(effects,context,losses){
  const {mix,options,parameters}=context;
  for(const [key,keys] of effects){
    const bound=[],declared=options.groups?.[key],members=declared??groupIds[key];
    if(!Array.isArray(members))throw Error('关联参数组应为 ID 数组 '+key);
    for(const id of new Set(members)){
      try{
        const t=mapParameter(parameters,id,options);if(!t)continue;
        const rule=mix.channels[t.name];
        const member=rule?.id===id?rule:rule?.partner?.id===id?rule.partner:null;
        if(member){
          if(member.fromEffect||rule.effect&&rule.effect!==key)throw Error('参数关联组冲突 '+key);
          rule.effect=key;
        }else{
          // Standalone motion3 files do not declare membership. Do not infer a
          // second eye solely because two default aliases share one slider.
          if(rule&&!declared)continue;
          accept({Id:id,Blend:'Overwrite'},keys,context,key);
        }
        bound.push(id);
      }catch(e){if(declared)losses.push(id+' '+e.message);}
    }
    if(!bound.length){losses.push(key+' 需要可驱动的参数组');continue;}
    (mix.effects??=Object.create(null))[key]=keys;
    (mix.asset??={groups:{}}).groups[key]=bound;
  }
}

function readChannels(rows,context,expression,restricted){
  const {losses}=context,effects=new Map();
  for(const row of rows){
    try{
      if(!row||typeof row.Id!=='string')throw Error('曲线缺少 ID');
      if(expression&&!Number.isFinite(row.Value))throw Error('表情参数需要数值');
      const keys=expression?[[0,row.Value]]:readCurve(row.Segments,restricted);
      if(!expression&&row.Target==='Model'&&Object.hasOwn(groupIds,row.Id)&&!Object.hasOwn(context.options.map??{},row.Id)){
        effects.set(row.Id,keys);continue;
      }
      if(!expression&&!['Parameter','PartOpacity','Model'].includes(row.Target))throw Error('未映射目标 '+row.Target);
      accept({...row,Blend:expression?row.Blend??'Add':'Overwrite'},keys,context);
    }catch(e){losses.push((row?.Id??'未知项')+' '+e.message);}
    context.timeKeys?.delete(row?.Id);
  }
  for(const id of context.timeKeys?.keys()??[])losses.push(id+' 表情时间键找不到同名参数行');
  modelEffects(effects,context,losses);
}

export function readCubismMotion(model,format,data,options,savedKeys,snapshot){
  const expression=format==='cubism-exp3',meta=expression?data:data.Meta;
  const rows=expression?data.Parameters:data.Curves;
  if(!Array.isArray(rows)||(!expression&&data.Version!==3))throw Error('请提供 motion3 或 exp3 的参数曲线 JSON');
  const duration=expression?options.duration??model.animation.duration:meta?.Duration;
  if(!Number.isFinite(duration)||duration<=0)throw Error('缺少有效动作时长');
  const id=options.id??(expression?'expression':'motion'),tracks=Object.create(null),losses=[],commands=[];
  if(model.animation.clips?.some(c=>c.id===id))throw Error('片段已存在，请更换映射选项 id');
  const fadeIn=setting(options.fadeIn??meta.FadeInTime,1),fadeOut=setting(options.fadeOut??meta.FadeOutTime,1);
  const mix={source:format,fadeIn,fadeOut,loop:!!meta.Loop,channels:Object.create(null)};
  if(Number.isFinite(meta.Fps)&&meta.Fps>0)mix.fps=meta.Fps;
  const partOptions={...options,map:{...poseMap(model.rig),...options.map}};
  let timeKeys;
  if(expression&&savedKeys!=null){
    if(typeof savedKeys!=='object'||Array.isArray(savedKeys))throw Error('表情 TimeKeys 应按外部参数 ID 分组');
    timeKeys=new Map(Object.entries(savedKeys));
    if(timeKeys.size&&snapshot===undefined)losses.push('旧包缺少表情快照，沿用原时间键，无法核对外部静态值的改动');
  }
  readChannels(rows,{tracks,mix,options,partOptions,parameters:model.rig.parameters,duration,timeKeys,snapshot,losses},expression,!!meta.AreBeziersRestricted);
  const switches=expression||options.poseKeys===false?[]:applyPoseTracks(model.rig,{tracks,mix,duration},losses);
  const events=eventKeys(data,duration,losses);
  if(!Object.keys(tracks).length&&!events.length){
    const error=Error('没有可导入的参数或事件。'+losses.join('、'));
    error.losses=losses;throw error;
  }
  commands.push({op:'motion-clip',id,label:options.label??id,duration,tracks,mix,...(events.length?{events}:{})});
  if(options.layer){
    const start=options.start??0,end=options.end??(mix.loop?model.animation.duration:start+duration);
    if(model.animation.layers?.some(l=>l.id===options.layer))throw Error('混合层已存在，请更换 layer');
    if(end>model.animation.duration)throw Error('混合层超出主时间轴，请延长工程或仅导入片段');
    commands.push({op:'motion-layer',id:options.layer,clip:id,start,end,fadeIn,fadeOut,fadeCurve:'sine',loop:mix.loop});
  }
  const mappings=Object.entries(mix.channels).map(([name,rule])=>{
    const {id,mode,gain,origin,partner,fromEffect}=rule;
    return {id,name,mode,gain,origin,other:partner?.id,effect:channelEffect(mix,rule),fromEffect,
      otherEffect:partner&&channelEffect(mix,rule,partner),otherFromEffect:partner?.fromEffect};
  });
  return {command:{op:'batch',commands},report:{id,duration,fadeIn,fadeOut,tracks:Object.keys(tracks),mappings,switches,events:events.length,losses}};
}
