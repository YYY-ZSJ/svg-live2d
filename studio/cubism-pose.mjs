import {outlineLosses} from './interop-outline-losses.mjs';
import {channelId,validParamId} from './parameter-id.mjs';
import {checkPartSwitches,switchChannels,switchSetup} from './part-switch.mjs';
import {indexTree} from './document-read.mjs';

const fallbackFade=.5;

export function partId(rig,group,name){
  return group.sourceIds?.[name]??rig.parameters[name].channel??name;
}

function mapPart(model,id,options){
  if(typeof id!=='string'||!id.trim())throw Error('缺少部件 ID');
  const rule=Object.hasOwn(options.map??{},id)?options.map[id]:undefined;
  const name=typeof rule==='string'?rule:rule?.target??channelId(model.rig.parameters,id)??id;
  if(rule===false||!validParamId(name))throw Error('请为部件指定有效的透明度参数 '+id);
  return name;
}

export function readPose(model,data,options={},saved=[]){
  if((data?.Version!=null&&data.Version!==3)||(data?.Type!=null&&data.Type!=='Live2D Pose')||!Array.isArray(data?.Groups)||!data.Groups.length)
    throw Error('请提供有效的 pose3.json 切换组');
  const commands=[],groups=[],losses=[],unbound=[],targets=Object.create(null);
  for(const key of Object.keys(data))if(!['Version','Type','Groups','FadeInTime'].includes(key))losses.push('未映射切换字段 '+key);
  const index=indexTree(model.source.svg),rig=model.rig,used=new Set(rig.partSwitches?.map(g=>g.id));
  const names=new Set(),bound=new Set(),parameters={...rig.parameters},composites=[...rig.composites??[]];
  const defaultFade=options.poseFade??data.FadeInTime??fallbackFade;
  for(const [i,rows] of data.Groups.entries()){
    if(!Array.isArray(rows))throw Error('切换组应为部件列表');
    const original=saved?.[i],sourceIds=Object.create(null);
    function part(id){
      if(names.has(id))throw Error('部件重复归组 '+id);
      names.add(id);
      const prior=Object.hasOwn(original?.Map??{},id)?original.Map[id]:null;
      const config=typeof prior==='string'&&!Object.hasOwn(options.map??{},id)?
        {map:{[id]:channelId(parameters,prior)??prior}}:options;
      const name=mapPart(model,id,config);
      sourceIds[name]=id;
      const target=Object.hasOwn(options.parts??{},id)?options.parts[id]:options.bindParts&&index.has(id)?id:null;
      if(target){
        if(!index.has(target)||bound.has(target))throw Error('部件指向不存在或重复的绘片 '+target);
        bound.add(target);targets[name]=target;
      }else if(!composites.some(c=>c.parameter===name))unbound.push(id);
      return name;
    }
    const members=rows.map(row=>{
      if(!Array.isArray(row?.Link??[]))throw Error('跟随部件 Link 需要列表');
      for(const key of Object.keys(row??{}))if(!['Id','Link'].includes(key))losses.push('未转换 '+row.Id+' 的 '+key);
      return {parameter:part(row?.Id),links:(row.Link??[]).map(part)};
    });
    const base=(options.prefix??'')+(original?.Id??'pose_'+(i+1));
    let id=base;
    for(let n=2;used.has(id);n++)id=base+'_'+n;
    used.add(id);
    const group={id,fade:options.poseFade??original?.Fade??defaultFade,members,sourceIds};
    const add=switchSetup({...model,rig:{...rig,parameters,composites}},group,targets);
    for(const c of add){
      if(c.op==='param.set')parameters[c.id]=c.value;
      if(c.op==='composite.set')composites.push(c.value);
    }
    commands.push(...add);groups.push(group);
  }
  checkPartSwitches({parameters,partSwitches:[...rig.partSwitches??[],...groups]});
  if(data.FadeInTime==null&&options.poseFade==null)losses.push('未提供过渡秒数，Studio 取 '+fallbackFade+' 秒');
  if(unbound.length)losses.push('部分参数尚未绑定绘片，可在部件切换与联动中指定');
  const report={groups:groups.map(g=>({id:g.id,fade:g.fade,members:g.members})),targets,unbound,losses};
  return {command:{op:'batch',commands},report};
}

export function writePose(model,options={},archive){
  const rig=model.rig,items=rig.partSwitches??[];
  if(!items.length)throw Error('请先建立部件切换组');
  const losses=[],fade=options.poseFade??items[0].fade;
  if(!Number.isFinite(fade)||fade<0)throw Error('无效的切换过渡时长');
  const ids=new Set(),saved=[],selected=[];
  const Groups=items.map(group=>{
    if(group.fade!==fade)losses.push(group.id+' 使用 '+group.fade+' 秒。pose3 共用 '+fade+' 秒，迁移 ZIP 另存组设置');
    const map=Object.create(null);
    function convert(name){
      const id=options.map?.[name]??partId(rig,group,name);
      if(typeof id!=='string'||!id.trim()||ids.has(id))throw Error('无效或重复的导出部件 ID '+id);
      ids.add(id);selected.push(name);map[id]=rig.parameters[name].channel??name;
      return id;
    }
    saved.push({Id:group.id,Fade:group.fade,Map:map});
    return group.members.map(m=>{
      const [Id,...Link]=switchChannels(m).map(convert);
      return {Id,Link};
    });
  });
  if(!archive)losses.push(...outlineLosses(model,selected));
  const data={Version:3,Type:'Live2D Pose',FadeInTime:fade,Groups};
  return {data,saved,report:{groups:Groups.length,parts:ids.size,losses}};
}
