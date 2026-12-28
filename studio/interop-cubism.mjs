import {outlineLosses} from './interop-outline-losses.mjs';
import {mapParameter,cubismParameters} from './cubism-parameters.mjs';
import {channelId,validParamId} from './parameter-id.mjs';

function records(data,key) {
  const list=data[key]??[];
  if(!Array.isArray(list))throw Error('Cubism 记录必须为列表 '+key);
  const used=new Set();
  for(const row of list) {
    if(typeof row?.Id!=='string' || !row.Id || used.has(row.Id) || typeof row.Name!=='string')throw Error('Cubism 记录缺失 ID、名称或有重复 '+key);
    used.add(row.Id);
  }
  return structuredClone(list);
}
function importGroups(model,meta,linked,commands,losses){
  const occupied=new Map((model.rig.parameterGroups??[]).map(g=>[g.id,g]));
  const direct=new Map(meta.ParameterGroups.map(g=>[g.Id,new Set()]));
  for(const row of meta.Parameters){
    if(!row.GroupId||!linked.has(row.Id))continue;
    if(!direct.has(row.GroupId)){losses.push('缺少参数组 '+row.GroupId);continue;}
    direct.get(row.GroupId).add(linked.get(row.Id));
  }
  for(const {Id,GroupId,Name} of meta.ParameterGroups){
    const members=[...direct.get(Id)];
    if(GroupId&&!direct.has(GroupId))losses.push('缺少父参数组 '+GroupId);
    if(!members.length)continue;
    if(!validParamId(Id)){losses.push('分组 ID 只保留在显示信息 '+Id);continue;}
    const prior=occupied.get(Id);
    if(prior&&(prior.label!==Name||prior.members.some(id=>!members.includes(id)))){
      losses.push('同名分组保留工程设置 '+Id);continue;
    }
    commands.push({op:'param.group',id:Id,label:Name.trim()||Id,members});
    meta.GroupLinks.push(Id);
  }
}

function supplied(id,options){
  if(Object.hasOwn(options.parameters??{},id))return options.parameters[id];
  if(!options.useStandardRanges||!Object.hasOwn(cubismParameters,id))return;
  const [,[min,max],,,neutral=0]=cubismParameters[id];
  return {min,max,default:neutral};
}

function displayTarget({Id,Name},current,params,options,saved){
  const explicit=Object.hasOwn(options.map??{},Id);
  const studio=explicit?undefined:saved?.get(Id);
  if(studio){
    if(!validParamId(studio.channel))throw Error('迁移包通道无效');
    const {gain,origin}=studio;
    if(gain!=null&&(!Number.isFinite(gain)||!gain||!Number.isFinite(origin)))throw Error('迁移包参数换算无效');
    const id=channelId(params,studio.channel);
    if(id)return {id,gain,origin};
  }
  try{
    // Resolve aliases against the destination, never against parameters
    // just created for a different source.
    const target=mapParameter(studio?current:params,Id,options);
    return target&&{id:target.name,gain:target.gain,origin:target.origin};
  }catch(error){
    const range=studio??supplied(Id,options);
    if(!range||!studio&&!validParamId(Id)||explicit)throw error;
    const id=studio?.channel??Id,label=typeof studio?.label==='string'?studio.label:Name;
    if(Object.hasOwn(params,id))throw Error('已有参数占用 '+id+'，请显式指定 map');
    const {min,max,default:neutral=Math.max(min,Math.min(0,max))}=range;
    if(![min,max,neutral].every(Number.isFinite)||min>=max||neutral<min||neutral>max)
      throw Error('参数范围或默认值无效');
    const value={min,max,default:neutral,label};
    if(typeof range.unit==='string')value.unit=range.unit;
    if(range.repeat===true)value.repeat=true;
    if(studio?.timePrecision==='float32')value.timePrecision='float32';
    return {id,value,gain:studio?.gain,origin:studio?.origin};
  }
}

export function readDisplay(model,data,options={},saved){
  if(data?.Version!==3)throw Error('需要 Version 3 的 Cubism 显示信息');
  const meta={Parameters:records(data,'Parameters'),ParameterGroups:records(data,'ParameterGroups'),Parts:records(data,'Parts'),
    Links:Object.create(null),GroupLinks:[]};
  const prior=model.interop?.['cubism-cdi3']?.ClipRules;
  if(prior)for(const {id} of model.animation.clips??[])if(Object.hasOwn(prior,id))
    (meta.ClipRules??=Object.create(null))[id]=prior[id];
  const losses=Object.keys(data).filter(k=>!['Version','Parameters','Parts','ParameterGroups'].includes(k)).map(k=>'未映射扩展字段 '+k);
  const commands=[],pending=[],skipped=[],linked=new Map(),created=[];
  const params={...model.rig.parameters};
  for(const row of meta.Parameters){
    const {Id}=row;
    try{
      const target=displayTarget(row,model.rig.parameters,params,options,saved);
      if(!target){skipped.push(Id);continue;}
      const {id,value,gain,origin}=target;
      if(value){
        params[id]=value;
        commands.push({op:'param.set',id,value,initial:value.default});
        created.push(id);
      }
      linked.set(Id,id);meta.Links[Id]=params[id].channel??id;
      if(gain!=null&&(meta.Links[Id]!==Id||gain!==1||origin!==0))
        (meta.SourceRules??=Object.create(null))[Id]={gain,origin};
    }catch(error){pending.push(Id);losses.push(Id+' '+error.message);}
  }
  if(options.importGroups!==false)importGroups(model,meta,linked,commands,losses);
  commands.push({op:'interop.meta',format:'cubism-cdi3',value:meta});
  const report={parameters:meta.Parameters.length,linked:linked.size,bindings:Object.fromEntries(linked),created,
    groups:meta.GroupLinks,skipped,requiresRanges:pending,losses};
  return {command:{op:'batch',commands},report};
}

export function writeDisplay(model){
  const meta=model.interop?.['cubism-cdi3']??{Parameters:[],ParameterGroups:[],Parts:[]};
  const {parameters:params,parameterGroups=[]}=model.rig,known=new Set(),losses=outlineLosses(model);
  const links=meta.GroupLinks??[],groups=new Map(parameterGroups.map(g=>[g.id,g]));
  const originals=new Set(meta.ParameterGroups.map(g=>g.Id));
  const groupRows=meta.ParameterGroups.map(g=>{
    const live=links.includes(g.Id)?groups.get(g.Id):null;
    return live?{...g,Name:live.label}:{...g};
  });
  for(const g of parameterGroups)if(!originals.has(g.id))groupRows.push({Id:g.id,GroupId:'',Name:g.label});
  function groupFor(id,prior){
    const all=parameterGroups.filter(g=>g.members.includes(id)&&(!originals.has(g.id)||links.includes(g.id)));
    if(all.length>1)losses.push(id+' 属于多个分组，cdi3 只保留一个');
    if(prior&&(!links.includes(prior)||all.some(g=>g.id===prior)))return prior;
    return all[0]?.id??'';
  }
  const parameters=meta.Parameters.map(p=>{
    const channel=meta.Links?.[p.Id]??p.Id,id=channelId(params,channel);
    if(!id)return {...p};
    known.add(id);
    const Name=channel===p.Id?params[id].label??p.Name:p.Name;
    return {...p,Name,GroupId:groupFor(id,p.GroupId)};
  });
  for(const [id,p] of Object.entries(params))if(!known.has(id))
    parameters.push({Id:p.channel??id,GroupId:groupFor(id),Name:p.label??id});
  losses.push('cdi3 只保存显示 ID、名称和分组。数值范围、变形、动画和 SVG 保存在原生工程。');
  return {data:{Version:3,Parameters:parameters,ParameterGroups:groupRows,Parts:structuredClone(meta.Parts)},
    report:{parameters:parameters.length,losses}};
}
