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
export function readDisplay(model,data,options) {
  if(data?.Version!==3)throw Error('需要 Version 3 的 Cubism 显示信息');
  const meta={Parameters:records(data,'Parameters'),ParameterGroups:records(data,'ParameterGroups'),Parts:records(data,'Parts')};
  const commands=[],pending=[];
  for(const row of meta.Parameters) {
    if(Object.hasOwn(model.rig.parameters,row.Id))continue;
    const p=options.parameters?.[row.Id];
    if(!p){pending.push(row.Id);continue;}
    commands.push({op:'param.set',id:row.Id,value:{...p,label:row.Name},initial:model.pose[row.Id]??p.default??Math.max(p.min,Math.min(0,p.max))});
  }
  commands.push({op:'interop.meta',format:'cubism-cdi3',value:meta});
  const losses=Object.keys(data).filter(k=>!['Version','Parameters','Parts','ParameterGroups'].includes(k)).map(k=>'未映射扩展字段 '+k);
  return {command:{op:'batch',commands},report:{parameters:meta.Parameters.length,linked:meta.Parameters.length-pending.length,requiresRanges:pending,losses}};
}
export function writeDisplay(model) {
  const meta=model.interop?.['cubism-cdi3']??{Parameters:[],ParameterGroups:[],Parts:[]};
  const parameters=meta.Parameters.map(p=>({...p,Name:model.rig.parameters[p.Id]?.label??p.Name}));
  const known=new Set(parameters.map(p=>p.Id));
  for(const [Id,p] of Object.entries(model.rig.parameters))if(!known.has(Id))parameters.push({Id,GroupId:'',Name:p.label??Id});
  return {data:{Version:3,Parameters:parameters,ParameterGroups:structuredClone(meta.ParameterGroups),Parts:structuredClone(meta.Parts)},
    report:{parameters:parameters.length,losses:['cdi3 只保存显示 ID、名称和分组；数值范围、变形、动画和 SVG 保存在原生工程。']}};
}
