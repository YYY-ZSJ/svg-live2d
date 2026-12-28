import {setValue} from './change-data.mjs';
import {validParamId} from './parameter-id.mjs';
import {checkedPose} from './document-read.mjs';

function validateList(rows,kind){
  const used=new Set();
  if(!Array.isArray(rows))throw Error('需要参数'+kind+'列表');
  for(const r of rows){
    if(!validParamId(r.id)||used.has(r.id)||!r.label?.trim())throw Error('参数'+kind+'名称或 ID 无效、重复');
    used.add(r.id);
  }
}

export function checkParameterLibrary(rig){
  const groups=rig.parameterGroups??[],marks=rig.parameterBookmarks??[];
  validateList(groups,'分组');validateList(marks,'书签');
  for(const {members,label} of groups){
    if(!Array.isArray(members)||!members.length||members.length!==new Set(members).size||
      members.some(id=>!Object.hasOwn(rig.parameters,id)))throw Error('分组 '+label+' 包含重复或缺失参数');
  }
  for(const {values,label} of marks){
    if(!Object.keys(values??{}).length)throw Error('空姿态书签 '+label);
    checkedPose(rig,values);
  }
  for(const [id,p] of Object.entries(rig.parameters)){
    if(p.timePrecision!==undefined&&p.timePrecision!=='float32')throw Error('参数时间精度无效 '+id);
    if(p.repeat!==undefined&&typeof p.repeat!=='boolean')throw Error('参数循环选项无效 '+id);
    if(p.channel!==undefined&&!validParamId(p.channel))throw Error('参数原始通道无效 '+id);
  }
}

export function planParameterList(model,cmd){
  const group=cmd.op==='param.group',key=group?'parameterGroups':'parameterBookmarks';
  const rows=[...model.rig[key]??[]],i=rows.findIndex(r=>r.id===cmd.id);
  if(cmd.remove){
    if(i<0)throw Error('找不到要删除的分组或书签');
    rows.splice(i,1);
  }else{
    const record={id:cmd.id,label:cmd.label??cmd.id,...(group?{members:cmd.members}:{values:cmd.values})};
    rows[i<0?rows.length:i]=record;
  }
  checkParameterLibrary({...model.rig,[key]:rows});
  return [setValue(model,['rig',key],rows)];
}

export function bookmarkPose(model,id){
  const entry=model.rig.parameterBookmarks?.find(r=>r.id===id);
  if(!entry)throw Error('请选择已有的姿态书签');
  return {op:'pose',values:structuredClone(entry.values)};
}
