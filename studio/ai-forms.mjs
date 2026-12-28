import {fields} from './ai-cues.mjs';

const channels=['angle','move','scale','visible','opacity'];
const pageSize=48;

function names(selection,label){
  const ids=Array.isArray(selection)?selection:[selection];
  if(!ids.length||new Set(ids).size!==ids.length||!ids.every(id=>typeof id==='string'&&id.trim()))
    throw Error(label+' 需要不重复的 ID');
  return ids;
}

function pick(rig,selection,label){
  const ids=names(selection,label);
  const byId=new Map((rig.forms??[]).map(form=>[form.id,form]));
  return ids.map(id=>{
    const form=byId.get(id);
    if(!form)throw Error('找不到关键形 '+id);
    if(form.axes.length!==1)throw Error(id+' 有多条轴，单格修改请用 form.key');
    return form;
  });
}

// 查形状轴的位置，不读取主轴时间，也不把网格顶点表装进回执。
export function findForms(model,request){
  const {forms,at,cursor=0,limit=pageSize}=fields(request,['forms','at','cursor','limit'],'find');
  if(at!==undefined&&!Number.isFinite(at))throw Error('at 是单轴参数值');
  if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isInteger(limit)||limit<1||limit>pageSize)
    throw Error('cursor 从 0 开始，limit 为 1 至 '+pageSize+' 的整数');
  const result=[];
  let total=0;
  for(const {id,target,pivot,axes:[axis],keys} of pick(model.rig,forms,'forms')){
    const entries=new Map(keys.map(k=>[k.at[0],k])),rows=[];
    for(const x of axis.keys){
      if(at!==undefined&&x!==at)continue;
      const index=total++;
      if(index<cursor||index>=cursor+limit)continue;
      const k=entries.get(x);
      if(!k){rows.push([x,null]);continue;}
      const {offsets,...value}=k.value;
      if(offsets)value.vertices=offsets.length;
      rows.push([x,value]);
    }
    if(rows.length)result.push({id,target,pivot,parameter:axis.parameter,keys:rows});
  }
  return {revision:model.revision,total,forms:result,...total>cursor+limit&&{next:cursor+limit}};
}

function readKeys(keys,label){
  if(!Array.isArray(keys)||!keys.length)throw Error(label+' 需要非空 keys');
  let previous=-Infinity;
  return keys.map((pair,i)=>{
    const where=label+'.keys['+i+']';
    if(!Array.isArray(pair)||pair.length!==2||!Number.isFinite(pair[0])||pair[0]<=previous)
      throw Object.assign(Error('每行是 [递增参数值,变换]'),{at:where});
    previous=pair[0];
    const value=fields(pair[1],channels,where);
    return {at:[pair[0]],value};
  });
}

function changedForm(form,parameter,keys,reset){
  const [axis]=form.axes;
  if(axis.parameter!==parameter)throw Error(form.id+' 使用 '+axis.parameter+'，请核对 parameter');
  if(reset){
    if(form.keys.some(k=>k.value.offsets||k.locked||k.generated))
      throw Error(form.id+' 含网格位移、锁定或自动格点，不支持覆盖');
    return {...form,axes:[{...axis,keys:keys.map(k=>k.at[0])}],keys};
  }
  const edited=[...form.keys],indices=new Map(edited.map((key,i)=>[key.at[0],i]));
  for(const {at,value} of keys){
    const i=indices.get(at[0]);
    if(i===undefined||edited[i].locked||edited[i].generated)throw Error(form.id+' 在 '+at[0]+' 没有可改的手工格点');
    edited[i]={...edited[i],value:{...edited[i].value,...value}};
  }
  return {...form,keys:edited};
}

function newForms(rig,{targets,parameter,pivot},keys,at){
  if(typeof parameter!=='string'||!Object.hasOwn(rig.parameters,parameter))throw Error('请指定已有参数 parameter');
  if(pivot===undefined&&keys.some(k=>k.value.angle!==undefined||k.value.scale!==undefined))
    throw Error('含旋转或缩放时请指定局部支点 pivot');
  return names(targets,at+'.targets').map(target=>{
    const id=parameter+'-'+target;
    const old=rig.forms?.find(f=>f.id===id||f.target===target&&f.axes.length===1&&f.axes[0].parameter===parameter);
    if(old)throw Error(old.id+' 已有绑定或重名，返修请用 ids');
    return {id,target,pivot:pivot??[0,0],axes:[{parameter,keys:keys.map(k=>k.at[0])}],keys};
  });
}

export function planForms(model,groups,emit){
  if(!Array.isArray(groups)||!groups.length)throw Error('forms 需要非空列表');
  const touched=new Set();
  let keys=0;
  for(const [i,row] of groups.entries()){
    const at='forms['+i+']';
    try{
      const {ids,targets,parameter,reset=false}=fields(row,['ids','targets','parameter','reset','pivot','keys'],at);
      if(targets!==undefined&&(ids!==undefined||row.reset!==undefined))throw Error('targets 新建不能与 ids 或 reset 混用');
      if(targets===undefined&&row.pivot!==undefined)throw Error('pivot 仅用于 targets 新建');
      if(typeof reset!=='boolean')throw Error('reset 仅接受布尔值');
      const samples=readKeys(row.keys,at);
      const forms=targets===undefined?pick(model.rig,ids,at):newForms(model.rig,row,samples,at);
      for(const form of forms){
        if(touched.has(form.id))throw Error('重复修改关键形 '+form.id);
        const value=targets===undefined?changedForm(form,parameter,samples,reset):form;
        emit({op:'form.set',value},at+'.'+form.id);
        touched.add(form.id);keys+=samples.length;
      }
    }catch(error){error.at??=at;throw error;}
  }
  return {count:touched.size,keys};
}
