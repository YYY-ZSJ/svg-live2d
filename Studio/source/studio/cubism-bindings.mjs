import {mapParameter} from './cubism-parameters.mjs';
import {channelId} from './parameter-id.mjs';
import {readDisplay,writeDisplay} from './interop-cubism.mjs';

const format='svg-live2d.cubism-bindings';
const displayInfo=()=>({Version:3,ParameterGroups:[],Parameters:[],Parts:[]});
function snapshot(display,parameters){
  for(const [id,p] of Object.entries(parameters)){
    if(![p.min,p.max,p.default,p.value].every(Number.isFinite)||p.min>=p.max||p.default<p.min||p.default>p.max)
      throw Error('参数范围、默认值或当前值无效 '+id);
    if(p.keys&&(!Array.isArray(p.keys)||!p.keys.every(Number.isFinite)))throw Error('参数键值无效 '+id);
  }
  return {format,version:1,display,parameters};
}

export function editorBindings(rows,groups,values){
  if(![rows,groups,values].every(Array.isArray))throw Error('编辑器返回的参数列表不完整');
  const current=new Map(values.map(v=>[v.Id,v.Value]));
  const display=displayInfo(),parameters=Object.create(null);
  const names=new Map();
  for(const g of groups){
    if(!g.GroupUID)continue;
    const Id='Group_'+String(g.GroupUID).replace(/[^a-zA-Z0-9_-]/g,'_');
    names.set(g.GroupUID,Id);
    display.ParameterGroups.push({Id,GroupId:'',Name:g.GroupName||Id});
  }
  for(const {Id,Name,GroupUID,Min,Max,Default,Type,Repeat,Keyform} of rows){
    display.Parameters.push({Id,Name:Name||Id,GroupId:names.get(GroupUID)??''});
    parameters[Id]={min:Min,max:Max,default:Default,value:current.get(Id),repeat:!!Repeat,type:Type??0,
      keys:(Keyform??[]).map(k=>k.Value)};
  }
  return snapshot(display,parameters);
}

// The host owns the reader and its lifetime. Copy all arrays before releasing it.
export function hostBindings(model,display=displayInfo()){
  const p=model?.parameters,copy=structuredClone(display),parameters=Object.create(null);
  if(!p?.ids||!p.minimumValues||!p.maximumValues||!p.defaultValues||!p.values)
    throw Error('本机读取器需要提供参数 ID、范围、默认值和当前值');
  const ids=new Set(copy.Parameters.map(row=>row.Id)),parts=new Set(copy.Parts.map(row=>row.Id));
  for(const [i,Id] of Array.from(p.ids).entries()){
    if(!ids.has(Id))copy.Parameters.push({Id,Name:Id,GroupId:''});
    parameters[Id]={min:p.minimumValues[i],max:p.maximumValues[i],default:p.defaultValues[i],value:p.values[i],
      repeat:!!p.repeats?.[i],type:p.types?.[i]??0,keys:Array.from(p.keyValues?.[i]??[])};
  }
  for(const Id of model.parts?.ids??[])if(!parts.has(Id))copy.Parts.push({Id,Name:Id});
  return snapshot(copy,parameters);
}

export async function readMocBindings(file,open,display){
  if(typeof open!=='function')throw Error('需要宿主提供有权使用的本机模型读取器');
  const handle=await open(await file.arrayBuffer());
  if(typeof handle?.close!=='function')throw Error('本机读取器应提供 model 和 close()');
  try{return hostBindings(handle.model,display);}
  finally{await handle.close();}
}

function addPose(model,commands,values,options){
  if(!Object.keys(values).length)return;
  if(options.applyPose)commands.push({op:'pose',values});
  if(options.bookmark===false)return;
  const base=options.bookmark??'cubismPose';
  let id=base;
  for(let i=2;model.rig.parameterBookmarks?.some(r=>r.id===id);i++)id=base+'_'+i;
  commands.push({op:'param.bookmark',id,label:options.label??'导入姿态',values});
  return id;
}

export function readBindings(model,data,options={}){
  if(data?.format!==format||data.version!==1||!data.parameters)throw Error('需要 Studio 参数快照');
  const {display,parameters}=snapshot(data.display,data.parameters);
  const ranges=Object.fromEntries(Object.entries(parameters).map(([id,p])=>[id,[p.min,p.max]]));
  const settings={...options,parameters:{...parameters,...options.parameters},ranges:{...ranges,...options.ranges}};
  const {command,report}=readDisplay(model,display,settings),params={...model.rig.parameters};
  for(const c of command.commands)if(c.op==='param.set')params[c.id]=c.value;
  const values=Object.create(null),counts=new Map(),rules=Object.create(null);
  for(const [id,p] of Object.entries(parameters)){
    if(!Object.hasOwn(report.bindings,id))continue;
    const {name,gain,origin,p:target}=mapParameter(params,id,settings);
    const value=p.value*gain+origin,count=counts.get(name)??0;
    const v=Math.min(target.max,Math.max(target.min,value));
    if(value!==v)report.losses.push(id+' 当前值已按范围截断');
    if(count)report.losses.push(id+' 与其他来源共用 '+name+'，按平均值保存姿态');
    values[name]=((values[name]??0)*count+v)/(count+1);counts.set(name,count+1);
    rules[id]={gain,origin};
  }
  const meta=command.commands.find(c=>c.op==='interop.meta').value;
  meta.SourceRanges=structuredClone(parameters);meta.SourceRules=rules;
  report.bookmark=addPose(model,command.commands,values,options);
  report.values=values;report.keyValues=Object.values(parameters).reduce((n,p)=>n+(p.keys?.length??0),0);
  report.losses.push('只迁移参数、键值位置、分组和姿态。原画网格、变形器与关键形内容需单独绑定。');
  return {command,report};
}

export function writeBindings(model){
  const {data,report}=writeDisplay(model),meta=model.interop?.['cubism-cdi3'],parameters=Object.create(null);
  for(const {Id} of data.Parameters){
    const id=channelId(model.rig.parameters,meta?.Links?.[Id]??Id),p=id&&model.rig.parameters[id];
    if(!p){report.losses.push(Id+' 没有绑定和范围');continue;}
    const current=model.pose[id]??p.default??Math.min(p.max,Math.max(p.min,0)),prior=meta?.SourceRanges?.[Id],rule=meta?.SourceRules?.[Id];
    if(prior&&rule)parameters[Id]={...prior,value:(current-rule.origin)/rule.gain};
    else parameters[Id]={min:p.min,max:p.max,default:p.default??Math.min(p.max,Math.max(p.min,0)),value:current,repeat:!!p.repeat};
  }
  return {data:snapshot(data,parameters),report};
}
