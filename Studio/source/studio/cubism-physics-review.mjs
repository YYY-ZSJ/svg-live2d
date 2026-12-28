import {validParamId} from './parameter-id.mjs';

// Only the Studio manifest records the exported settings. Counts, labels
// and the order of independent groups do not change a group's motion.
export function physicsSnapshot({Meta:{Fps,EffectiveForces},PhysicsSettings}){
  return {Meta:{Fps,EffectiveForces},PhysicsSettings};
}

export function physicsChoiceError(issue){
  return Object.assign(Error(issue),{at:'asset.options.physics3',losses:[issue],
    hint:'用 asset 包名 issues 核对已外改的组 ID，去掉 physics3 可保留原生链'});
}

function indexed(rows,key){
  const result=new Map();
  for(const row of rows){
    const id=row?.[key];
    result.set(id,result.has(id)?null:row);
  }
  return result;
}

function value(v){
  if(v===undefined)return '缺失';
  if(typeof v==='string')return v.slice(0,36);
  if(v&&typeof v==='object')return Array.isArray(v)?'数组':'对象';
  return String(v);
}

// Preserve array positions (vertices, inputs, outputs), ignoring key order.
// The short receipt points to one change and counts the rest in that group.
function compare(before,after,path=''){
  const stack=[[before,after,path]];
  let first,count=0;
  while(stack.length){
    const [a,b,key]=stack.pop();
    if(a===b)continue;
    if(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){
      const names=new Set([...Object.keys(a),...Object.keys(b)]);
      for(const k of names){
        const field=Array.isArray(a)?key+'['+k+']':[key,k].filter(Boolean).join('.');
        stack.push([Object.hasOwn(a,k)?a[k]:undefined,Object.hasOwn(b,k)?b[k]:undefined,field]);
      }
    }else{
      first??=key+' '+value(a)+'→'+value(b);
      count++;
    }
  }
  return {first,count};
}

function influence(old,next){
  const targets=new Set();
  for(const setting of [old,next])if(Array.isArray(setting.Output)){
    for(const output of setting.Output){
      const id=output?.Destination?.Id;
      if(validParamId(id))targets.add(id);
    }
  }
  return targets.size?'，影响 '+[...targets].slice(0,2).join('、')+(targets.size>2?' 等 '+targets.size+' 项':''):'';
}

export function reviewPhysics({assets,pendulums,physicsSnapshot:snapshot},requested){
  const data=assets.find(a=>a.role==='physics')?.data;
  const issues=[],selected=new Map(),review={issues,selected};
  if(requested!==undefined&&(!Array.isArray(requested)||!requested.length||!requested.every(validParamId)
    ||new Set(requested).size!==requested.length))
    throw physicsChoiceError('physics3 需要明确且不重复的物理组 ID 数组');
  const wanted=new Set(requested);
  function unavailable(reason){
    if(wanted.size)throw physicsChoiceError(reason);
    issues.push({issue:reason});
    return review;
  }
  if(!Array.isArray(pendulums)||(!data&&!snapshot)){
    if(wanted.size)throw physicsChoiceError('需要同时包含原生链和 physics3 的 Studio 迁移包');
    return review;
  }
  if(snapshot===undefined)return unavailable('旧包缺少物理快照，保留原生链，无法核对 physics3 外改');
  if(!Array.isArray(snapshot?.PhysicsSettings)||!snapshot.PhysicsSettings.length||!Number.isFinite(snapshot.Meta?.Fps))
    return unavailable('物理快照无效，保留原生链，请核对 assets.json');
  if(data?.Version!==3||!Array.isArray(data.PhysicsSettings)||!data.Meta||typeof data.Meta!=='object'||Array.isArray(data.Meta))
    return unavailable('缺少有效的 physics3，保留原生链，请复核配套文件');

  const fps=data.Meta.Fps;
  if(fps!==undefined&&(!Number.isFinite(fps)||fps<=0))
    return unavailable('physics3 的 Meta.Fps 需要正数，保留原生链，请复核帧率');
  for(const key of ['Wind','Gravity']){
    const force=data.Meta.EffectiveForces?.[key];
    if(force!==undefined&&![force?.X,force?.Y].every(Number.isFinite))
      return unavailable('physics3 的 '+key+' 需要有效 X、Y 数值，保留原生链');
  }
  const native=indexed(pendulums,'id'),before=indexed(snapshot.PhysicsSettings,'Id'),now=indexed(data.PhysicsSettings,'Id');
  const global=compare(snapshot.Meta,physicsSnapshot(data).Meta,'Meta');
  for(const id of new Set([...before.keys(),...now.keys()])){
    const old=before.get(id),next=now.get(id);
    let reason;
    if(!validParamId(id)||old===null||next===null)reason='标准组 ID 无效或重名';
    else if(!old)reason='外部新增组，未自动建立';
    else if(!next)reason='外部已删组，保留原生链';
    else if(native.get(id)?.solver!=='planar')reason='缺少唯一同名原生二维摆链';
    if(reason){
      const chain=typeof id==='string'?id:'未知组';
      issues.push({chain,issue:chain+' · '+reason+'，请核对组 ID'});
      continue;
    }
    const local=compare(old,next);
    const changes=local.count+global.count;
    if(!changes)continue;
    const diff=[local,global].filter(d=>d.count).map(d=>d.first+(d.count>1?' 等 '+d.count+' 处':'')).join('，');
    const choose=wanted.has(id);
    if(choose)selected.set(id,next);
    const plan=choose?'整组按 physics3 小角度近似，原生限角、混合及初态留在源包':
      '保留原生。采用整组近似用 physics3:["'+id+'"]';
    issues.push({chain:id,changes,issue:id+' · '+diff+influence(old,next)+'，'+plan});
  }
  for(const id of wanted)if(!selected.has(id))
    throw physicsChoiceError(id+' 没有可单独采用的同名物理改动，请核对新增、删除、重名或未改变的组');
  return review;
}
